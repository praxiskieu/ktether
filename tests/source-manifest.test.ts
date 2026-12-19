import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, lstat, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { collectSourceManifest, loadProjectConfig } from "../packages/cli/src/index.js";
import { formatValidationErrors } from "../packages/core/src/index.js";

const git = promisify(execFile);
let directory: string;

beforeEach(async () => {
  directory = await createRetryRunbookFixtures();
});

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function load() {
  const config = await loadProjectConfig(join(directory, "quiz.config.json"));
  if (!config.ok) throw new Error(formatValidationErrors(config));
  return config.value;
}

async function collect() {
  const result = await collectSourceManifest(await load());
  if (!result.ok) throw new Error(formatValidationErrors(result));
  return result.value;
}

const fingerprint = (bytes: Buffer) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

test("writes the manifest contract with exact bytes, root-relative paths, and Git HEAD separate from source versions", async () => {
  const config = await load();
  const marker = "SYNTHETIC-UNSELECTED-CONTENT";
  await writeFile(join(config.sourceRoots[1]!.path, "unselected.md"), marker);
  const result = await collect();
  const written = await readFile(result.manifestPath, "utf8");

  expect(result.manifestPath).toBe(join(config.paths.inputs, "source-manifest.json"));
  expect(JSON.parse(written)).toEqual(result.manifest);
  expect(result.manifest.sourceSet).toEqual({
    id: config.projectId,
    roots: config.sourceRoots,
    selectedPaths: config.selectedPaths.map(({ absolutePath }) => absolutePath),
    collectionConfig: config.collectionConfig,
  });
  expect(result.manifest.sourceFiles.map(({ kind, path, gitCommit }) => ({ kind, path, gitCommit }))).toEqual([
    { kind: "git", path: "retry-policy.json", gitCommit: null },
    { kind: "markdown", path: "retry-runbook.md", gitCommit: undefined },
  ]);
  for (const source of result.manifest.sourceFiles) {
    const root = config.sourceRoots.find(({ id }) => id === source.rootId)!;
    expect(source.version).toBe(fingerprint(await readFile(join(root.path, source.path))));
    expect(source.sourceSetId).toBe(result.manifest.sourceSet.id);
  }
  expect(written).not.toContain(marker);
  expect(written).not.toContain("retryDelaySeconds");
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});

test("uncommitted Git edits change the fingerprint while preserving the HEAD and source ID", async () => {
  const config = await load();
  const root = config.sourceRoots[0]!.path;
  await git("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Initial synthetic policy"], { cwd: root });
  const { stdout } = await git("git", ["rev-parse", "HEAD"], { cwd: root });
  const before = (await collect()).manifest.sourceFiles[0]!;
  expect(before.gitCommit).toBe(stdout.trim());

  const path = join(root, before.path);
  await appendFile(path, " \r\n");
  const after = (await collect()).manifest.sourceFiles[0]!;
  expect(after.id).toBe(before.id);
  expect(after.gitCommit).toBe(before.gitCommit);
  expect(after.version).toBe(fingerprint(await readFile(path)));
  expect(after.version).not.toBe(before.version);
});

test("the same relative filename in separate roots receives distinct stable identifiers", async () => {
  const config = await load();
  const path = "same.md";
  for (const root of config.sourceRoots) await writeFile(join(root.path, path), "identical text");
  const custom = {
    ...config,
    selectedPaths: config.sourceRoots.map(({ id, path: root }) => ({ rootId: id, path, absolutePath: join(root, path) })),
  };
  const result = await collectSourceManifest(custom);
  if (!result.ok) throw new Error(formatValidationErrors(result));
  const files = result.value.manifest.sourceFiles;
  expect(files.map(({ path }) => path)).toEqual([path, path]);
  expect(new Set(files.map(({ id }) => id)).size).toBe(2);
  expect(new Set(files.map(({ version }) => version)).size).toBe(1);

  custom.selectedPaths.reverse();
  const reversed = await collectSourceManifest(custom);
  if (!reversed.ok) throw new Error(formatValidationErrors(reversed));
  expect(reversed.value.manifest.sourceFiles).toEqual([...files].reverse());
});

test("preserves a previously written manifest when collection fails", async () => {
  const config = await load();
  const previous = await collect();
  const before = await readFile(previous.manifestPath, "utf8");
  const { id, path: root } = config.sourceRoots[0]!;
  await writeFile(join(root, ".env"), "SYNTHETIC-CREDENTIAL");
  config.selectedPaths.push({ rootId: id, path: ".env", absolutePath: join(root, ".env") });

  expect(await collectSourceManifest(config)).toMatchObject({
    ok: false, issues: [{ code: "source_excluded" }],
  });
  expect(await readFile(previous.manifestPath, "utf8")).toBe(before);
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});

test("rejects a symlink manifest destination without touching its target", async () => {
  const config = await load();
  const manifestPath = join(config.paths.inputs, "source-manifest.json");
  const target = join(directory, "keep.json");
  await rm(manifestPath);
  await writeFile(target, "untouched");
  await symlink(target, manifestPath);

  expect(await collectSourceManifest(config)).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_manifest_write_failed" }],
  });
  expect(await readFile(target, "utf8")).toBe("untouched");
  expect((await lstat(manifestPath)).isSymbolicLink()).toBe(true);
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});

test("concurrent successful collections publish a complete manifest and clean up their temporary files", async () => {
  const config = await load();
  const results = await Promise.all([collectSourceManifest(config), collectSourceManifest(config)]);
  const content = await readFile(join(config.paths.inputs, "source-manifest.json"), "utf8");
  for (const result of results) {
    if (!result.ok) throw new Error(formatValidationErrors(result));
    expect(JSON.parse(content)).toEqual(result.value.manifest);
  }
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});
