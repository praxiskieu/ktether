import { appendFile, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { collectSourceManifest, loadProjectConfig, stageSourceInputs } from "../packages/cli/src/index.js";
import { formatValidationErrors, type ValidationResult } from "../packages/core/src/index.js";

let directory: string;

beforeEach(async () => {
  directory = await createRetryRunbookFixtures();
});

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

function valueOf<T>(result: ValidationResult<T>): T {
  if (!result.ok) throw new Error(formatValidationErrors(result));
  return result.value;
}

async function load() {
  return valueOf(await loadProjectConfig(join(directory, "quiz.config.json")));
}

test("stages only the selected exact bytes and maps source IDs privately to originals", async () => {
  const config = await load();
  await writeFile(join(config.sourceRoots[1]!.path, "dummy-secret.md"), "SYNTHETIC UNSELECTED CONTENT");
  await appendFile(config.selectedPaths[1]!.absolutePath, "\r\n\t");
  const { manifest, manifestPath } = valueOf(await collectSourceManifest(config));
  const originalManifest = await readFile(manifestPath);
  const published = await readdir(config.paths.published);

  const run = valueOf(await stageSourceInputs(config));
  expect(run.inputDirectory).toBe(join(config.paths.inputs, "staging", run.runId, "sources"));
  expect(run.draftDirectory).toBe(join(config.paths.drafts, run.runId));
  expect(run.mappingPath).toBe(join(dirname(run.inputDirectory), "source-map.json"));
  expect(await readdir(run.inputDirectory)).toEqual(["001.json", "002.md"]);
  expect(await readdir(run.draftDirectory)).toEqual([]);
  expect(await readdir(config.paths.published)).toEqual(published);
  expect(await readFile(manifestPath)).toEqual(originalManifest);

  const expected = manifest.sourceFiles.map((source, index) => ({
    sourceFileId: source.id,
    sourceVersion: source.version,
    stagedFile: index === 0 ? "001.json" : "002.md",
    originalPath: join(config.sourceRoots.find(({ id }) => id === source.rootId)!.path, source.path),
  }));
  expect(JSON.parse(await readFile(run.mappingPath, "utf8"))).toEqual(expected);
  expect(run.sources).toEqual(expected.map(({ originalPath: _originalPath, ...reference }) => reference));
  for (const { stagedFile, originalPath } of expected) {
    expect(await readFile(join(run.inputDirectory, stagedFile))).toEqual(await readFile(originalPath));
  }
});

test("an edited source aborts staging and leaves the existing manifest intact", async () => {
  const config = await load();
  const { manifestPath } = valueOf(await collectSourceManifest(config));
  const originalManifest = await readFile(manifestPath);
  const existingDrafts = await readdir(config.paths.drafts);
  await appendFile(config.selectedPaths[0]!.absolutePath, "SYNTHETIC EDIT");

  expect(await stageSourceInputs(config)).toEqual({
    ok: false, stage: "stage", issues: [{ code: "stage_source_changed" }],
  });
  expect(await readFile(manifestPath)).toEqual(originalManifest);
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
  expect(await readdir(config.paths.drafts)).toEqual(existingDrafts);
});

test("rejects a new eligible file in a selected directory", async () => {
  const config = await load();
  const root = config.sourceRoots[1]!;
  config.selectedPaths[1] = { rootId: root.id, path: ".", absolutePath: root.path };
  valueOf(await collectSourceManifest(config));
  await writeFile(join(root.path, "added.md"), "synthetic new evidence");

  expect(await stageSourceInputs(config)).toMatchObject({
    ok: false, stage: "stage", issues: [{ code: "stage_source_changed" }],
  });
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});

test("rejects duplicate source IDs in the manifest", async () => {
  const config = await load();
  const { manifest, manifestPath } = valueOf(await collectSourceManifest(config));
  manifest.sourceFiles[1]!.id = manifest.sourceFiles[0]!.id;
  await writeFile(manifestPath, JSON.stringify(manifest));

  expect(await stageSourceInputs(config)).toEqual({
    ok: false, stage: "stage", issues: [{ code: "source_manifest_invalid" }],
  });
  expect(await readdir(config.paths.inputs)).toEqual(["source-manifest.json"]);
});

test("rejects a symlink manifest and leaves the target untouched", async () => {
  const config = await load();
  const { manifestPath } = valueOf(await collectSourceManifest(config));
  const target = join(directory, "manifest-copy.json");
  const content = await readFile(manifestPath);
  await writeFile(target, content);
  await rm(manifestPath);
  await symlink(target, manifestPath);

  expect(await stageSourceInputs(config)).toEqual({
    ok: false, stage: "stage", issues: [{ code: "source_manifest_unreadable" }],
  });
  expect(await readFile(target)).toEqual(content);
});

test("rejects staging redirected to the published directory", async () => {
  const config = await load();
  valueOf(await collectSourceManifest(config));
  const before = await readdir(config.paths.published);
  await symlink(config.paths.published, join(config.paths.inputs, "staging"));

  expect(await stageSourceInputs(config)).toEqual({
    ok: false, stage: "stage", issues: [{ code: "stage_write_failed" }],
  });
  expect(await readdir(config.paths.published)).toEqual(before);
});

test("concurrent staging creates independent input and output directories", async () => {
  const config = await load();
  valueOf(await collectSourceManifest(config));
  const runs = (await Promise.all([stageSourceInputs(config), stageSourceInputs(config)])).map(valueOf);
  expect(new Set(runs.map(({ runId }) => runId)).size).toBe(2);
  expect((await readdir(join(config.paths.inputs, "staging"))).sort()).toEqual(runs.map(({ runId }) => runId).sort());
  for (const run of runs) {
    expect(await readdir(run.inputDirectory)).toEqual(["001.json", "002.md"]);
    expect(await readdir(run.draftDirectory)).toEqual([]);
  }
});
