import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { createBackupSnapshot, publishApprovedPackage, type SourceManifest } from "../packages/cli/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";
import type { ReviewedQuizDocument } from "../packages/core/src/index.js";

const run = promisify(execFile);
const ktether = fileURLToPath(new URL("../bin/ktether", import.meta.url));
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

test("backs up selected workspace files, standalone evidence and recorded Git commits through ktether", async () => {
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

  const result = await run(ktether, ["backup", "--config", config, "--destination", destination]);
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
  await expect(run(ktether, ["backup", "--config", config]))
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

async function backupFixture(configPath = config) {
  const result = await createBackupSnapshot(destination, configPath);
  if (!result.ok) throw new Error("Expected a successful synthetic backup.");
  return result.value;
}

test("a sixth successful backup prunes only the oldest eligible snapshot for the exact project", async () => {
  const otherConfig = join(project, "other.config.json");
  const configuration = JSON.parse(await readFile(config, "utf8"));
  await writeFile(otherConfig, JSON.stringify({ ...configuration, projectId: "synthetic+retry-runbook" }));
  const other = await backupFixture(otherConfig);
  const completed = [];
  for (let index = 0; index < 5; index++) completed.push(await backupFixture());
  const [oldest, ...keep] = completed;

  const corrupt = await copyWithTimestamp(oldest, "2000-01-01T00:00:00.000Z");
  await writeFile(join(corrupt, "workspace", "quiz.config.json"), "DUMMY-CORRUPT");
  const incomplete = await copyWithTimestamp(oldest, "2001-01-01T00:00:00.000Z");
  await rm(join(incomplete, "snapshot-manifest.json"));
  const link = join(destination, oldest.snapshotId.replace(/^\d{4}/, "2002"));
  await symlink(oldest.snapshotPath, link);
  const unfinished = await mkdtemp(join(destination, ".quiz-backup-"));
  await cp(join(oldest.snapshotPath, "snapshot-manifest.json"), join(unfinished, "snapshot-manifest.json"));

  const before = await readdir(destination);
  await symlink(destination, join(project, "instructions"));
  const failed = await createBackupSnapshot(destination, config, 1);
  expect(failed).toMatchObject({ ok: false, issues: [{ code: "backup_input_unreadable" }] });
  expect(await readdir(destination)).toEqual(before);
  await rm(join(project, "instructions"));

  const sixth = await backupFixture();
  expect(sixth.prunedCount).toBe(1);
  expect(await readdir(destination)).toEqual([
    ...before.filter((id) => id !== oldest.snapshotId), sixth.snapshotId,
  ].sort());
  for (const { snapshotPath } of [...keep, other, sixth]) {
    expect(await readFile(join(snapshotPath, "snapshot-manifest.json"), "utf8")).toContain('"schemaVersion": "1"');
  }
});

async function copyWithTimestamp(snapshot: { snapshotPath: string; snapshotId: string }, timestamp: string) {
  const id = timestamp.replace(/[:.]/g, "-") + snapshot.snapshotId.slice("0000-00-00T00-00-00-000Z".length);
  const path = join(destination, id);
  await cp(snapshot.snapshotPath, path, { recursive: true });
  const manifestPath = join(path, "snapshot-manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await writeFile(manifestPath, JSON.stringify({ ...manifest, createdAt: timestamp, snapshotId: id }));
  return path;
}

test("honors an explicit retention override through ktether and rejects invalid counts", async () => {
  const first = await backupFixture();
  const args = ["backup", "--config", config, "--destination", destination, "--retain"];
  for (const count of ["0", "1.5", "9007199254740992"]) {
    await expect(run(ktether, [...args, count])).rejects.toMatchObject({
      code: 2, stdout: "", stderr: expect.stringContaining("invalid_arguments"),
    });
  }
  expect(await readdir(destination)).toEqual([first.snapshotId]);

  const outcome = await run(ktether, [...args, "1"]);
  expect(outcome.stderr).toBe("");
  expect(outcome.stdout).toContain("Pruned 1 expired snapshot(s).");
  const [remaining] = await readdir(destination);
  expect(await readdir(destination)).toHaveLength(1);
  expect(remaining).not.toBe(first.snapshotId);
  expect(outcome.stdout).toContain(remaining);
});

test("keeps a finalized backup and reports retention separately when its timestamp falls outside the window", async () => {
  const first = await backupFixture();
  const future = await copyWithTimestamp(first, "9999-01-01T00:00:00.000Z");
  await rm(first.snapshotPath, { recursive: true });
  const outcome = await run(ktether, ["backup", "--config", config, "--destination", destination,
    "--retain", "1"]);
  expect(outcome.stdout).toContain("Created snapshot");
  expect(outcome.stderr).toContain("Snapshot saved. Retention did not finish.");
  expect(await readdir(destination)).toHaveLength(2);
  expect(await readFile(join(future, "snapshot-manifest.json"), "utf8")).toContain("9999-01-01");
});

test("fails cleanly when this project already holds a backup lock", async () => {
  const first = await backupFixture();
  const lockKey = createHash("sha256").update("synthetic-retry-runbook").digest("hex");
  const lock = join(destination, `.quiz-backup-${lockKey}.lock`);
  await writeFile(lock, "synthetic lock");
  const args = ["backup", "--config", config, "--destination", destination];
  await expect(run(ktether, args)).rejects.toMatchObject({
    code: 1, stdout: "", stderr: expect.stringContaining("backup_write_conflict"),
  });
  expect(await readdir(destination)).toEqual([basename(lock), first.snapshotId].sort());
  expect(await readFile(lock, "utf8")).toBe("synthetic lock");
});
