import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import fastify from "fastify";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createPublishedPackageReader } from "../apps/server/src/published-package-index.js";
import { quizRoutes } from "../apps/server/src/quiz-routes.js";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { createBackupSnapshot, publishApprovedPackage, restoreBackupSnapshot } from "../packages/cli/src/index.js";
import type { ReviewedQuizDocument } from "../packages/core/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";

const run = promisify(execFile);
const ktether = fileURLToPath(new URL("../bin/ktether", import.meta.url));
const manifestName = "snapshot-manifest.json";
const publishedPath = "published/retry-quiz.json";
const recoveryPath = "recovery/root-2/retry-runbook.md";
const configName = "synthetic.config.json";
let directory: string;
let project: string;
let snapshot: string;

beforeAll(async () => {
  directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-restore-test-"));
  project = await createRetryRunbookFixtures({ includeContractFixtures: false });
  const config = join(project, configName);
  await rename(join(project, "quiz.config.json"), config);
  const input = join(project, "drafts", "retry.reviewed.json");
  const reviewed: ReviewedQuizDocument = JSON.parse(await readFile(input, "utf8"));
  for (const question of reviewed.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(reviewed, question.id);
    }
  }
  await writeFile(input, JSON.stringify(reviewed));
  expect((await publishApprovedPackage(reviewed, { configPath: config })).ok).toBe(true);
  const result = await createBackupSnapshot(directory, config);
  if (!result.ok) throw new Error("Expected a synthetic backup.");
  snapshot = result.value.snapshotPath;
});

afterAll(async () => {
  if (project) await rm(project, { recursive: true, force: true });
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("restores through ktether and serves the approved quiz after the original sources disappear", async () => {
  const originalSources = join(project, "sources");
  const movedSources = join(project, "offline-sources");
  const destination = join(directory, "new-workspace");
  await rename(originalSources, movedSources);
  try {
    const result = await run(ktether, ["restore", "--snapshot", snapshot, "--destination", destination]);
    expect(result).toMatchObject({ stdout: expect.stringContaining("verified files"), stderr: "" });
    await expect(readdir(originalSources)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(join(destination, configName))).toEqual(await readFile(join(project, configName)));
    expect(await readFile(join(destination, publishedPath))).toEqual(await readFile(join(project, publishedPath)));
    expect(await readFile(join(destination, recoveryPath)))
      .toEqual(await readFile(join(movedSources, "markdown", "retry-runbook.md")));
    expect(await readdir(destination)).not.toContain(manifestName);

    const server = fastify();
    try {
      await server.register(quizRoutes, {
        readPublishedPackages: createPublishedPackageReader(join(destination, "published"), (message) => {
          throw new Error(message);
        }),
      });
      const catalogue = await server.inject("/api/v1/quizzes");
      expect(catalogue.statusCode).toBe(200);
      expect(catalogue.json()).toMatchObject([{ id: "retry-quiz", questionCount: 2 }]);
      const quiz = await server.inject("/api/v1/quizzes/retry-quiz");
      expect(quiz.statusCode).toBe(200);
      expect(quiz.json()).toEqual(JSON.parse(await readFile(join(project, publishedPath), "utf8")));
    } finally {
      await server.close();
    }
  } finally {
    await rename(movedSources, originalSources);
  }
});

test("restores into an existing empty directory without replacing the original source", async () => {
  const destination = join(directory, "empty");
  await mkdir(destination);
  const original = join(project, "sources", "markdown", "retry-runbook.md");
  const bytes = await readFile(original);
  try {
    await writeFile(original, "# Changed synthetic original");
    await expect(restoreBackupSnapshot(snapshot, destination)).resolves.toMatchObject({ ok: true });
    expect(await readFile(original, "utf8")).toBe("# Changed synthetic original");
    expect(await readFile(join(destination, recoveryPath))).toEqual(bytes);
  } finally {
    await writeFile(original, bytes);
  }
});

test("rejects an existing workspace, source root, linked destination and snapshot overlap", async () => {
  const linked = join(directory, "linked");
  const empty = join(directory, "linked-target");
  const sourceRoot = join(project, "sources", "markdown");
  await mkdir(empty);
  await symlink(empty, linked);
  for (const destination of [project, sourceRoot, linked, join(snapshot, "nested"), directory]) {
    await expect(restoreBackupSnapshot(snapshot, destination)).resolves.toMatchObject({
      ok: false, issues: [{ code: "restore_destination_invalid" }],
    });
  }
  expect(await readdir(empty)).toEqual([]);
  expect(await readFile(join(project, configName))).toEqual(await readFile(join(snapshot, "workspace", configName)));
  expect(await readFile(join(sourceRoot, "retry-runbook.md"))).toEqual(await readFile(join(snapshot, recoveryPath)));
});

test("rejects a tampered file without changing the empty destination or exposing content", async () => {
  const copy = join(directory, "changed-snapshot");
  const destination = join(directory, "empty-on-failure");
  await cp(snapshot, copy, { recursive: true });
  await mkdir(destination);
  await writeFile(join(copy, "workspace", publishedPath), "DUMMY-SYNTHETIC-TAMPERING");
  const before = await readdir(directory);
  try {
    await run(ktether, ["restore", "--snapshot", copy, "--destination", destination]);
    throw new Error("Expected restore to reject the changed file.");
  } catch (error) {
    expect(error).toMatchObject({
      code: 1, stdout: "", stderr: expect.stringContaining("[restore] restore_snapshot_invalid"),
    });
    expect(error).not.toMatchObject({ stderr: expect.stringContaining("DUMMY-SYNTHETIC-TAMPERING") });
    expect(error).not.toMatchObject({ stderr: expect.stringContaining(copy) });
  }
  expect(await readdir(destination)).toEqual([]);
  expect(await readdir(directory)).toEqual(before);
});

test.each([
  "/absolute.json", "workspace/../../escape.json", "workspace/C:/escape.json",
  "workspace/..\\escape.json", "workspace/published//retry-quiz.json",
  "workspace/published/retry-quiz.json", "workspace/published", `workspace/${recoveryPath}`,
])("rejects an unsafe or conflicting manifest path (%s) without creating a destination", async (path) => {
  const caseDirectory = await mkdtemp(join(directory, "invalid-path-"));
  const copy = join(caseDirectory, "snapshot");
  const destination = join(caseDirectory, "workspace");
  await cp(snapshot, copy, { recursive: true });
  const manifestPath = join(copy, manifestName);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.files.push({ path, sha256: manifest.files[0].sha256 });
  await writeFile(manifestPath, JSON.stringify(manifest));
  await expect(restoreBackupSnapshot(copy, destination)).resolves.toMatchObject({
    ok: false, issues: [{ code: "restore_snapshot_invalid" }],
  });
  expect(await readdir(caseDirectory)).toEqual(["snapshot"]);
});

test.each(["file", "directory", "extra", "missing", "snapshot", "manifest"])(
  "rejects an incomplete inventory or symlink (%s)",
  async (kind) => {
    const caseDirectory = await mkdtemp(join(directory, "invalid-inventory-"));
    const copy = join(caseDirectory, "snapshot");
    const destination = join(caseDirectory, "workspace");
    const listed = join(copy, "workspace", publishedPath);
    await cp(snapshot, copy, { recursive: true });
    if (kind === "file" || kind === "missing") await rm(listed);
    if (kind === "file") await symlink(join(snapshot, "workspace", publishedPath), listed);
    if (kind === "directory") {
      await rm(join(copy, "workspace", "published"), { recursive: true });
      await symlink(join(snapshot, "workspace", "published"), join(copy, "workspace", "published"));
    }
    if (kind === "extra") await symlink(join(snapshot, manifestName), join(copy, "link"));
    if (kind === "snapshot") {
      await rm(copy, { recursive: true });
      await symlink(snapshot, copy);
    }
    if (kind === "manifest") {
      await rm(join(copy, manifestName));
      await symlink(join(snapshot, manifestName), join(copy, manifestName));
    }
    await expect(restoreBackupSnapshot(copy, destination)).resolves.toMatchObject({
      ok: false, issues: [{ code: "restore_snapshot_invalid" }],
    });
    expect(await readdir(caseDirectory)).toEqual(["snapshot"]);
  },
);

test("requires both CLI options", async () => {
  for (const args of [["--snapshot", snapshot], ["--destination", directory]]) {
    await expect(run(ktether, ["restore", ...args])).rejects.toMatchObject({
      code: 2, stderr: expect.stringContaining("invalid_arguments"),
    });
  }
});
