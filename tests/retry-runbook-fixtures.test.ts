import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, expect, test } from "vitest";
import draftSchema from "@quiz/core/schemas/draft.schema.json";
import reviewedSchema from "@quiz/core/schemas/reviewed.schema.json";
import publishedSchema from "@quiz/core/schemas/published.schema.json";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import type { DraftQuizDocument, PublishedQuizPackage, ReviewedQuizDocument } from "../packages/core/src/index.js";

const run = promisify(execFile);
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv, ["date-time"]);
ajv.addSchema([draftSchema, reviewedSchema, publishedSchema]);

let directory: string;
beforeAll(async () => {
  directory = await createRetryRunbookFixtures();
});
afterAll(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function readJson<T = unknown>(path: string): Promise<T> {
  return JSON.parse(await readFile(join(directory, path), "utf8"));
}

test.each([
  ["drafts/retry.draft.json", draftSchema],
  ["drafts/handoff.draft.json", draftSchema],
  ["drafts/retry.reviewed.json", reviewedSchema],
  ["published/retry.json", publishedSchema],
] as const)("%s passes its schema", async (path, schema) => {
  expect(ajv.validate(schema, await readJson(path)), ajv.errorsText(ajv.errors)).toBe(true);
});

test("source selections resolve to the recorded bytes in both roots", async () => {
  const config = await readJson<{
    sourceRoots: DraftQuizDocument["sourceSet"]["roots"];
    selectedPaths: Array<{ rootId: string; path: string }>;
  }>("quiz.config.json");
  const manifest = await readJson<Pick<DraftQuizDocument, "sourceSet" | "sourceFiles">>(
    "inputs/source-manifest.json",
  );

  expect(config.sourceRoots).toEqual(manifest.sourceSet.roots);
  const roots = new Map(config.sourceRoots.map((root) => [root.id, root.path]));
  expect(config.selectedPaths.map(({ rootId, path }) => join(roots.get(rootId)!, path)))
    .toEqual(manifest.sourceSet.selectedPaths);
  expect(manifest.sourceFiles.map(({ rootId, path }) => ({ rootId, path }))).toEqual(config.selectedPaths);

  for (const source of manifest.sourceFiles) {
    const root = roots.get(source.rootId)!;
    expect(isAbsolute(root)).toBe(true);
    const bytes = await readFile(join(root, source.path));
    expect(source.version).toBe(`sha256:${createHash("sha256").update(bytes).digest("hex")}`);
  }

  const [policy, runbook] = manifest.sourceFiles;
  expect(policy).toMatchObject({ kind: "git", gitCommit: null });
  const { stdout } = await run("git", ["ls-files", "--error-unmatch", "--", policy!.path], {
    cwd: roots.get(policy!.rootId),
  });
  expect(stdout.trim()).toBe(policy!.path);
  expect(runbook?.kind).toBe("markdown");
  expect(runbook).not.toHaveProperty("gitCommit");
});

test("keeps conflicting and rejected candidates out of the published quiz", async () => {
  const draft = await readJson<DraftQuizDocument>("drafts/retry.draft.json");
  const handoff = await readJson<DraftQuizDocument>("drafts/handoff.draft.json");
  const reviewed = await readJson<ReviewedQuizDocument>("drafts/retry.reviewed.json");
  const published = await readJson<PublishedQuizPackage>("published/retry.json");

  expect(handoff.topic.id).not.toBe(draft.topic.id);
  expect(draft.questions.map(({ review }) => review.status)).toEqual(Array(4).fill("draft"));
  expect(reviewed.questions.map(({ review }) => review.status)).toEqual([
    "approved", "approved", "draft", "rejected",
  ]);
  expect(reviewed.questions[2]).toMatchObject({
    id: "q-3",
    correctChoiceIds: [],
    explanation: null,
    sourceRefs: [{ sourceFileId: "retry-policy" }, { sourceFileId: "retry-runbook" }],
  });
  expect(published.quiz.questionIds).toEqual(["q-1", "q-2"]);
  expect(published.questions.map(({ type, correctChoiceIds }) => [type, correctChoiceIds])).toEqual([
    ["single_answer", ["a"]],
    ["multiple_answer", ["a", "b"]],
  ]);
  expect(published.questions).toEqual(reviewed.questions.filter(({ review }) => review.status === "approved"));

  for (const document of [draft, handoff, reviewed, published]) {
    const sources = new Map(document.sourceFiles.map(({ id, version }) => [id, version]));
    for (const { sourceRefs } of [...document.questions, ...document.engineeringProcesses]) {
      for (const ref of sourceRefs) {
        expect(ref.sourceVersion).toBe(sources.get(ref.sourceFileId));
      }
    }
  }
});

test.each([
  ["unsupported-version", "/schemaVersion"],
  ["draft-in-published", "/questions/0/review/status"],
])("the %s variant fails published schema validation", async (name, instancePath) => {
  const input = await readJson(`invalid/${name}.json`);
  expect(ajv.validate(publishedSchema, input)).toBe(false);
  expect(ajv.errors).toContainEqual(expect.objectContaining({ instancePath }));
});

test("relationship variants pass the schema but contain deliberately broken references", async () => {
  const dangling = await readJson<PublishedQuizPackage>("invalid/dangling-choice.json");
  const unknown = await readJson<PublishedQuizPackage>("invalid/unknown-source.json");
  for (const input of [dangling, unknown]) {
    expect(ajv.validate(publishedSchema, input), ajv.errorsText(ajv.errors)).toBe(true);
  }

  const [question] = dangling.questions;
  expect(question.choices.map(({ id }) => id)).not.toContain(question.correctChoiceIds[0]);
  expect(unknown.sourceFiles.map(({ id }) => id))
    .not.toContain(unknown.questions[0].sourceRefs[0].sourceFileId);
});
