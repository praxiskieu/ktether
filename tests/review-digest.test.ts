import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import { expect, test } from "vitest";
import type { ReviewedQuizDocument } from "../packages/core/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";

test("matches RFC 8785 primitive and number serialization vectors", () => {
  expect(canonicalize({ numbers: [Number("333333333.33333329"), 1e30, 4.50, 0.002, 1e-27], literals: [null, true, false] }))
    .toBe('{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27]}');
  expect(canonicalize([Number.MIN_VALUE, -0, Number.MAX_VALUE, 9007199254740992]))
    .toBe("[5e-324,0,1.7976931348623157e+308,9007199254740992]");
  const sample = "€$\u000f\nA'B\"\\\"/";
  expect(canonicalize({ string: sample })).toBe('{"string":' + JSON.stringify(sample) + "}");
});

test("sorts property names by UTF-16 code units and rejects invalid JSON data", () => {
  expect(canonicalize({ "\ufb33": 7, "😀": 6, "€": 5, "ö": 4, "\u0080": 3, "1": 2, "\r": 1 }))
    .toBe('{"\\r":1,"1":2,"\u0080":3,"ö":4,"€":5,"😀":6,"\ufb33":7}');
  expect(() => canonicalize({ value: "\ud800" })).toThrow();
  expect(() => canonicalize({ value: Infinity })).toThrow();
});

function reviewDocument(): ReviewedQuizDocument {
  const document = structuredClone(publishedQuiz);
  const source = { ...document.sourceFiles[0], id: "A-process-only", path: "process.md" };
  document.sourceFiles.push(source);
  document.engineeringProcesses[0]!.sourceRefs.push({
    sourceFileId: source.id,
    sourceVersion: source.version,
    heading: "Process",
  });
  return document;
}

test("hashes the complete selected review object with unique, ID-sorted sources", () => {
  const document = reviewDocument();
  const before = structuredClone(document);
  const { review: _review, ...question } = document.questions[0]!;
  const [directSource, processSource] = document.sourceFiles;
  const canonical = canonicalize({
    question,
    topic: document.topic,
    engineeringProcess: document.engineeringProcesses[0],
    sources: [processSource, directSource],
  })!;

  const digest = computeReviewedContentDigest(document, question.id);
  expect(digest).toBe(`sha256:${createHash("sha256").update(canonical, "utf8").digest("hex")}`);
  expect(document).toEqual(before);
  document.sourceFiles.reverse();
  expect(computeReviewedContentDigest(document, question.id)).toBe(digest);
});

test("preserves the digest when object keys or excluded metadata change", () => {
  const document = reviewDocument();
  const digest = computeReviewedContentDigest(document, "q-1");
  const reordered = Object.fromEntries(Object.entries(document.topic).reverse()) as typeof document.topic;
  document.topic = reordered;
  document.questions[0]!.review = { status: "draft" };
  document.contentWorkflow.version = "2";
  document.generationRun.instructionsVersion = "2";
  document.sourceSet.roots[0].path = "/synthetic/unavailable";
  document.sourceFiles.push({ ...document.sourceFiles[0]!, id: "uncited" });
  expect(computeReviewedContentDigest(document, "q-1")).toBe(digest);
});

test.each([
  ["choice order", (doc: ReviewedQuizDocument) => { doc.questions[0]!.choices.reverse(); }],
  ["topic learning goal", (doc: ReviewedQuizDocument) => { doc.topic.learningGoal = "Find the retry owner."; }],
  ["linked process", (doc: ReviewedQuizDocument) => { doc.engineeringProcesses[0]!.name = "Updated procedure"; }],
  ["process-only source metadata", (doc: ReviewedQuizDocument) => { doc.sourceFiles[1]!.path = "changed.md"; }],
  ["question extension", (doc: ReviewedQuizDocument) => {
    const extended = { ...doc.questions[0]!, tags: ["retry"] };
    doc.questions[0] = extended;
  }],
] as const)("changes the digest when %s changes", (_label, edit) => {
  const document = reviewDocument();
  const digest = computeReviewedContentDigest(document, "q-1");
  edit(document);
  expect(computeReviewedContentDigest(document, "q-1")).not.toBe(digest);
});

test("uses null and only question sources when the quiz has no linked process", () => {
  const document = reviewDocument();
  delete document.quiz.engineeringProcessId;
  const { review: _review, ...question } = document.questions[0]!;
  const canonical = canonicalize({
    question,
    topic: document.topic,
    engineeringProcess: null,
    sources: [document.sourceFiles[0]],
  })!;
  expect(computeReviewedContentDigest(document, question.id))
    .toBe(`sha256:${createHash("sha256").update(canonical, "utf8").digest("hex")}`);
});

test("fails when content required by the review object is missing or ambiguous", () => {
  const document = reviewDocument();
  expect(() => computeReviewedContentDigest(document, "missing")).toThrow("matching question");
  document.sourceFiles.push(document.sourceFiles[0]!);
  expect(() => computeReviewedContentDigest(document, "q-1")).toThrow("duplicated");
  document.sourceFiles.pop();
  document.engineeringProcesses[0]!.sourceRefs[0].sourceVersion = `sha256:${"0".repeat(64)}`;
  expect(() => computeReviewedContentDigest(document, "q-1")).toThrow("recorded version");
  document.engineeringProcesses = [];
  expect(() => computeReviewedContentDigest(document, "q-1")).toThrow("matching engineering process");
});
