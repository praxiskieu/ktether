import { createHash } from "node:crypto";
import { appendFile, chmod, copyFile, readFile, readdir, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { formatReviewBatch, prepareReviewCandidate, prepareReviewCandidates, type ReviewDecision } from "../packages/cli/src/review-candidate.js";
import { persistReviewDecision, persistReviewDecisions, readReviewSnapshot } from "../packages/cli/src/review-decision.js";
import type { ReviewedQuizDocument, ValidationResult } from "../packages/core/src/index.js";
import { validateReviewedPackage } from "../packages/core/src/package-validation.js";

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

function valueOf<T>(result: ValidationResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.value;
}

async function candidate(decision: ReviewDecision, reviewer?: string) {
  const snapshot = valueOf(await readReviewSnapshot(input, config));
  const preview = valueOf(await prepareReviewCandidate(snapshot.document, "q-1", decision, config, reviewer));
  return { snapshot, preview };
}

async function saveApproval() {
  const { snapshot, preview } = await candidate("approved", "Synthetic reviewer");
  valueOf(await persistReviewDecision(snapshot, preview, config));
  return { before: snapshot.document, digest: preview.candidateDigest };
}

test("records one synthetic approval atomically and keeps other records and file mode", async () => {
  await chmod(input, 0o640);
  const beforeStat = await stat(input);
  const { before, digest } = await saveApproval();
  const written: ReviewedQuizDocument = JSON.parse(await readFile(input, "utf8"));
  const { review, ...content } = written.questions[0]!;
  const { review: _previous, ...original } = before.questions[0]!;

  expect(content).toEqual(original);
  expect(review).toEqual({
    status: "approved", reviewerName: "Synthetic reviewer",
    reviewedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    contentDigest: digest,
  });
  expect(written.questions.slice(1)).toEqual(before.questions.slice(1));
  expect(validateReviewedPackage(written).ok).toBe(true);
  const afterStat = await stat(input);
  expect(afterStat.ino).not.toBe(beforeStat.ino);
  expect(afterStat.mode & 0o777).toBe(0o640);
  expect((await readdir(dirname(input))).filter((name) => name.startsWith(".review-"))).toEqual([]);
});

test("rejection removes all approval metadata without changing the question content", async () => {
  const { before } = await saveApproval();
  const { snapshot, preview } = await candidate("rejected");
  valueOf(await persistReviewDecision(snapshot, preview, config));
  const written = JSON.parse(await readFile(input, "utf8"));

  expect(written.questions[0]).toEqual({ ...before.questions[0], review: { status: "rejected" } });
  expect(written.questions.slice(1)).toEqual(before.questions.slice(1));
  expect(validateReviewedPackage(written).ok).toBe(true);
});

test("a document edit after preview prevents a write and preserves the intervening edit", async () => {
  const { snapshot, preview } = await candidate("approved", "Synthetic reviewer");
  await appendFile(input, "\n");
  const edited = await readFile(input);
  const result = await persistReviewDecision(snapshot, preview, config);
  expect(result).toMatchObject({ ok: false, issues: [{ code: "review_input_changed" }] });
  expect(await readFile(input)).toEqual(edited);
});

test("changed linked evidence after preview prevents a write", async () => {
  const { snapshot, preview } = await candidate("approved", "Synthetic reviewer");
  await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), "\nSynthetic edit\n");
  const result = await persistReviewDecision(snapshot, preview, config);
  expect(result).toMatchObject({ ok: false, issues: [{ code: "evidence_source_changed" }] });
  expect(await readFile(input)).toEqual(snapshot.bytes);
  expect((await readdir(dirname(input))).filter((name) => name.startsWith(".review-"))).toEqual([]);
});

test("records 1,001 selected synthetic draft decisions and keeps excluded questions unchanged", async () => {
  const snapshot = valueOf(await readReviewSnapshot(input, config));
  const document = snapshot.document;
  const template = document.questions[0]!;
  const selected = Array.from({ length: 1001 }, (_, index) => ({
    ...template, id: `synthetic-${index + 1}`, prompt: `Synthetic question ${index + 1}?`,
  }));
  const excluded = document.questions.at(-1)!;
  document.questions = [...selected, excluded];
  document.quiz.questionIds = document.questions.map(({ id }) => id);
  await writeFile(input, JSON.stringify(document));
  const current = valueOf(await readReviewSnapshot(input, config));
  const batch = valueOf(await prepareReviewCandidates(current.document, selected.map(({ id }) => id),
    "approved", config, "Synthetic batch reviewer"));
  const preview = JSON.parse(formatReviewBatch(document.quiz.id, "synthetic-revision", batch));
  expect(preview.questions).toHaveLength(1001);
  expect(preview.evidence.length).toBeLessThan(batch.length);

  await expect(persistReviewDecisions(current, batch, config)).resolves.toMatchObject({ ok: true });
  const written = valueOf(validateReviewedPackage(JSON.parse(await readFile(input, "utf8"))));
  expect(written.questions.filter(({ review }) => review.status === "approved")).toHaveLength(1001);
  expect(written.questions.at(-1)).toEqual(excluded);
  expect(await readdir(dirname(input))).not.toContain(expect.stringMatching(/^\.review-/));
});

test("a failed evidence recheck leaves the entire batch unchanged", async () => {
  const snapshot = valueOf(await readReviewSnapshot(input, config));
  const batch = valueOf(await prepareReviewCandidates(snapshot.document, ["q-1", "q-2"], "approved", config, "Synthetic reviewer"));
  await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), "\nSynthetic edit\n");
  await expect(persistReviewDecisions(snapshot, batch, config)).resolves.toMatchObject({
    ok: false, issues: expect.arrayContaining([expect.objectContaining({ code: "evidence_source_changed" })]),
  });
  expect(await readFile(input)).toEqual(snapshot.bytes);
});

test("preserves a competing review lock and allows a fresh decision after operator recovery", async () => {
  const { snapshot, preview } = await candidate("rejected");
  const lockKey = createHash("sha256").update(basename(input), "utf8").digest("hex");
  const lock = join(dirname(input), `.review-${lockKey}.lock`);
  await writeFile(lock, "synthetic competing lock", { flag: "wx" });
  const result = await persistReviewDecision(snapshot, preview, config);
  expect(result).toMatchObject({ ok: false, issues: [{ code: "review_write_conflict" }] });
  expect(await readFile(lock, "utf8")).toBe("synthetic competing lock");
  expect(await readFile(input)).toEqual(snapshot.bytes);

  await unlink(lock);
  const fresh = await candidate("rejected");
  expect(await persistReviewDecision(fresh.snapshot, fresh.preview, config)).toMatchObject({ ok: true });
  expect(JSON.parse(await readFile(input, "utf8")).questions[0].review).toEqual({ status: "rejected" });
});

test("review writes only accept working files in the configured drafts directory", async () => {
  const outside = join(fixture, "published", "synthetic.json");
  await copyFile(input, outside);
  const link = join(fixture, "drafts", "linked.json");
  await symlink(outside, link);
  expect(await readReviewSnapshot(outside, config)).toMatchObject({
    ok: false, issues: [{ code: "review_input_outside_drafts" }],
  });
  expect(await readReviewSnapshot(link, config)).toMatchObject({
    ok: false, issues: [{ code: "input_unreadable" }],
  });
});
