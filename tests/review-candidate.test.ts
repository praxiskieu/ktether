import { appendFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { formatReviewCandidate, prepareReviewCandidate } from "../packages/cli/src/review-candidate.js";
import type { ReviewedQuizDocument } from "../packages/core/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";

let fixture: string;
let input: string;
let config: string;

beforeEach(async () => {
  fixture = await createRetryRunbookFixtures();
  input = join(fixture, "drafts", "retry.draft.json");
  config = join(fixture, "quiz.config.json");
});

afterEach(async () => {
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

async function draft(): Promise<ReviewedQuizDocument> {
  return JSON.parse(await readFile(input, "utf8"));
}

test("shows the exact digest inputs and verified cited lines for one question", async () => {
  const document = await draft();
  const original = structuredClone(document);
  const manifestPath = join(fixture, "inputs", "source-manifest.json");
  const beforeManifest = await readFile(manifestPath);
  const beforeDraft = await readFile(input);
  const result = await prepareReviewCandidate(document, "q-1", "approved", config, "Synthetic reviewer");
  if (!result.ok) throw new Error(JSON.stringify(result));

  const { review: _review, ...question } = document.questions[0]!;
  const output = JSON.parse(formatReviewCandidate(result.value));
  expect(output).toMatchObject({
    decision: "approved", reviewer: "Synthetic reviewer", currentStatus: "draft",
    candidateDigest: computeReviewedContentDigest(document, question.id),
    question, topic: document.topic, engineeringProcess: document.engineeringProcesses[0],
    sources: document.sourceFiles,
  });
  expect(output.question).not.toHaveProperty("review");
  expect(output).not.toHaveProperty("questions");
  expect(output.evidence).toContainEqual(expect.objectContaining({
    owner: { record: "question", id: "q-1" },
    sourceVersion: document.sourceFiles[0]!.version,
    lines: [{ number: 3, text: '  "retryDelaySeconds": 30' }],
  }));
  expect(output.evidence).toContainEqual(expect.objectContaining({
    owner: { record: "engineeringProcess", id: "retry-process" },
    sourceFileId: "retry-runbook",
    lines: expect.arrayContaining([{ number: 3, text: "## Before retrying" }]),
  }));
  expect(document).toEqual(original);
  expect(await readFile(input)).toEqual(beforeDraft);
  expect(await readFile(manifestPath)).toEqual(beforeManifest);
});

test("blocks a candidate when evidence cited only by the linked process changed", async () => {
  const document = await draft();
  await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), "\nSYNTHETIC EDIT\n");

  expect(await prepareReviewCandidate(document, "q-1", "approved", config)).toMatchObject({
    ok: false, stage: "review", issues: [
      { code: "evidence_source_changed", record: "engineeringProcess", id: "retry-process", relatedId: "retry-runbook" },
    ],
  });
});

test("reports an unknown question and accepts unresolved evidence only for a rejection preview", async () => {
  const document = await draft();
  expect(await prepareReviewCandidate(document, "missing", "approved", config)).toMatchObject({
    ok: false, issues: [{ code: "review_question_missing", id: "missing" }],
  });
  expect(await prepareReviewCandidate(document, "q-4", "approved", config)).toMatchObject({
    ok: false, issues: [{ code: "evidence_unresolved", id: "q-4" }],
  });
  expect(await prepareReviewCandidate(document, "q-4", "rejected", config)).toMatchObject({
    ok: true, value: { decision: "rejected", question: { id: "q-4", explanation: null } },
  });
});

test("renders untrusted terminal controls as JSON escapes without changing their values", async () => {
  const document = await draft();
  const prompt = "Synthetic \u001b[2J\u009b\u202e text";
  document.questions[0]!.prompt = prompt;
  const result = await prepareReviewCandidate(document, "q-1", "approved", config);
  if (!result.ok) throw new Error(JSON.stringify(result));

  const rendered = formatReviewCandidate(result.value);
  for (const control of ["\u001b", "\u009b", "\u202e"]) expect(rendered).not.toContain(control);
  expect(JSON.parse(rendered).question.prompt).toBe(prompt);
});
