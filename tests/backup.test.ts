import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { createBackupSnapshot, publishApprovedPackage, type SourceManifest } from "../packages/cli/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";
import type { ReviewedQuizDocument } from "../packages/core/src/index.js";

const run = promisify(execFile);
let project: string;
let destination: string;
let config: string;

beforeEach(async () => {
  project = await createRetryRunbookFixtures({ includeContractFixtures: false });
  destination = await mkdtemp(join(await realpath(tmpdir()), "quiz-backup-test-"));
  config = join(project, "quiz.config.json");
});

afterEach(async () => {
  if (project) await rm(project, { recursive: true, force: true });
  if (destination) await rm(destination, { recursive: true, force: true });
});

test("backs up selected workspace files, standalone evidence and recorded Git commits through npm", async () => {
  const gitRoot = join(project, "sources", "git");
  const git = { cwd: gitRoot, env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" } };
  await writeFile(join(gitRoot, "tracked.md"), "# Synthetic Git evidence");
  await run("git", ["add", "--", "tracked.md"], git);
  await run("git", ["-c", "user.name=Synthetic fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Synthetic backup fixture"], git);
  const commit = (await run("git", ["rev-parse", "HEAD"], git)).stdout.trim();
  const configuration = JSON.parse(await readFile(config, "utf8"));
  configuration.selectedPaths.push({ rootId: "policy-repo", path: "tracked.md" });
  await writeFile(config, JSON.stringify(configuration));
  const manifestPath = join(project, "inputs", "source-manifest.json");
  const manifest: SourceManifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const reviewedPath = join(project, "drafts", "retry.reviewed.json");
  const reviewed: ReviewedQuizDocument = JSON.parse(await readFile(reviewedPath, "utf8"));
  for (const files of [manifest.sourceFiles, reviewed.sourceFiles]) {
    for (const source of files) {
      if (source.kind === "git") source.gitCommit = commit;
    }
  }
  for (const question of reviewed.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(reviewed, question.id);
    }
  }
  await writeFile(manifestPath, JSON.stringify(manifest));
  await writeFile(reviewedPath, JSON.stringify(reviewed));
  expect((await publishApprovedPackage(reviewed, { configPath: config })).ok).toBe(true);

  await mkdir(join(project, "instructions"));
  await mkdir(join(project, "drafts", "logs"));
  await mkdir(join(project, "drafts", "nested", ".git"), { recursive: true });
  for (const path of ["drafts/.env", "drafts/credentials.json", "drafts/logs/chat.draft.json",
    "drafts/nested/unwanted.draft.json", "inputs/agent-history.json", "instructions/session.md",
    "sources/markdown/unselected.md"]) {
    await writeFile(join(project, path), "DUMMY-PRIVATE-MARKER");
  }
  await writeFile(join(project, "instructions", "authoring-v1.md"), "# Synthetic authoring instructions");

  const result = await run("npm", ["run", "--silent", "backup", "--", "--config", config, "--destination", destination]);
  expect(result.stderr).toBe("");
  const snapshots = await readdir(destination);
  expect(snapshots).toHaveLength(1);
  const [snapshotId] = snapshots;
  expect(result.stdout).toContain(snapshotId);
  expect(snapshotId).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z-synthetic-retry-runbook-/);
  const snapshot = join(destination, snapshotId);
  const backup = JSON.parse(await readFile(join(snapshot, "snapshot-manifest.json"), "utf8"));
  expect(backup).toMatchObject({
    snapshotId, schemaVersion: "1", projectId: "synthetic-retry-runbook",
    gitSources: expect.arrayContaining([
      expect.objectContaining({ rootId: "policy-repo", path: "retry-policy.json", gitCommit: commit }),
      expect.objectContaining({ rootId: "policy-repo", path: "retry-policy.json", gitCommit: null }),
    ]),
  });
  expect(new Date(backup.createdAt).toISOString()).toBe(backup.createdAt);
  expect(backup.files.map(({ path }: { path: string }) => path).sort()).toEqual([
    "recovery/root-2/retry-runbook.md",
    "workspace/drafts/handoff.draft.json",
    "workspace/drafts/retry.draft.json",
    "workspace/drafts/retry.reviewed.json",
    "workspace/inputs/source-manifest.json",
    "workspace/instructions/authoring-v1.md",
    "workspace/published/retry-quiz.json",
    "workspace/quiz.config.json",
  ]);
  for (const { path, sha256 } of backup.files) {
    const bytes = await readFile(join(snapshot, path));
    expect(sha256).toBe(`sha256:${createHash("sha256").update(bytes).digest("hex")}`);
    expect(bytes.toString("utf8")).not.toContain("DUMMY-PRIVATE-MARKER");
  }
  expect(await readFile(join(snapshot, "recovery/root-2/retry-runbook.md")))
    .toEqual(await readFile(join(project, "sources/markdown/retry-runbook.md")));
});

test("rejects missing and overlapping destinations", async () => {
  await expect(run("npm", ["run", "--silent", "backup", "--", "--config", config]))
    .rejects.toMatchObject({ code: 2, stderr: expect.stringContaining("invalid_arguments") });
  for (const path of [join(destination, "missing"), project, join(project, "sources", "git")]) {
    await expect(createBackupSnapshot(path, config)).resolves.toMatchObject({
      ok: false,
      issues: [{ code: "backup_destination_invalid" }],
    });
  }
});

test("removes an incomplete snapshot and preserves an earlier one", async () => {
  const first = await createBackupSnapshot(destination, config);
  if (!first.ok) throw new Error("Expected a successful synthetic backup.");
  const manifestPath = join(first.value.snapshotPath, "snapshot-manifest.json");
  const previous = await readFile(manifestPath);
  await symlink(destination, join(project, "instructions"));

  await expect(createBackupSnapshot(destination, config)).resolves.toMatchObject({
    ok: false, issues: [{ code: "backup_input_unreadable" }],
  });
  expect(await readdir(destination)).toEqual([first.value.snapshotId]);
  expect(await readFile(manifestPath)).toEqual(previous);
});
