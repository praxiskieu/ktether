import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { loadProjectConfig } from "../packages/cli/src/index.js";
import { formatValidationErrors } from "../packages/core/src/index.js";
import type { ProjectConfig } from "../packages/cli/src/index.js";

let fixture: string;
let scratch: string;
let fixtureConfig: Omit<ProjectConfig, "configPath" | "projectDirectory" | "collectionConfig" | "server" | "selectedPaths"> & {
  selectedPaths: Array<{ rootId: string; path: string }>;
};

beforeAll(async () => {
  fixture = await createRetryRunbookFixtures();
  scratch = await mkdtemp(join(await realpath(tmpdir()), "quiz-project-config-test-"));
  fixtureConfig = JSON.parse(await readFile(join(fixture, "quiz.config.json"), "utf8"));
});

afterAll(async () => {
  for (const directory of [fixture, scratch]) {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

async function loadExample(name: string, patch: Record<string, unknown>) {
  const file = join(scratch, `${name}.json`);
  await writeFile(file, JSON.stringify({ ...fixtureConfig, ...patch }));
  return loadProjectConfig(file);
}

test("resolves the synthetic fixture from a working directory other than the config directory", async () => {
  const configPath = join(fixture, "quiz.config.json");
  expect(process.cwd()).not.toBe(fixture);
  const result = await loadProjectConfig(relative(process.cwd(), configPath));
  if (!result.ok) throw new Error(formatValidationErrors(result));

  const manifest = JSON.parse(await readFile(join(fixture, "inputs/source-manifest.json"), "utf8"));
  expect(result.value).toMatchObject({
    configPath,
    projectDirectory: fixture,
    projectId: fixtureConfig.projectId,
    topic: fixtureConfig.topic,
    requestedQuestionCount: fixtureConfig.requestedQuestionCount,
    sourceRoots: manifest.sourceSet.roots,
    collectionConfig: manifest.sourceSet.collectionConfig,
    paths: { inputs: join(fixture, "inputs"), drafts: join(fixture, "drafts"), published: join(fixture, "published") },
    server: { host: "127.0.0.1", port: 4317 },
  });
  expect(result.value.selectedPaths.map(({ absolutePath }) => absolutePath)).toEqual(manifest.sourceSet.selectedPaths);
  expect(result.value.selectedPaths.map(({ rootId, path }) => ({ rootId, path }))).toEqual(fixtureConfig.selectedPaths);
});

test("loads valid configuration without accessing unused roots or creating output directories", async () => {
  const root = join(scratch, "absent-source");
  const result = await loadExample("no-source-access", {
    sourceRoots: [{ id: "unavailable", path: root }],
    selectedPaths: [{ rootId: "unavailable", path: "." }],
    paths: { inputs: "output/inputs", drafts: "output/drafts", published: "output/published" },
    collectionConfig: { additionalExtensions: [".rst"] },
    server: { port: 4321 },
  });
  if (!result.ok) throw new Error(formatValidationErrors(result));

  expect(result.value.selectedPaths).toEqual([{ rootId: "unavailable", path: ".", absolutePath: root }]);
  expect(result.value.paths.drafts).toBe(join(scratch, "output", "drafts"));
  expect(result.value.collectionConfig).toEqual({
    additionalExtensions: [".rst"], maxFileBytes: 1048576, maxFiles: 200, maxTotalBytes: 20971520,
  });
  expect(result.value.server).toEqual({ host: "127.0.0.1", port: 4321 });
  await expect(readFile(join(scratch, "output", "drafts"))).rejects.toMatchObject({ code: "ENOENT" });
});

test.each([
  ["projectId", { projectId: undefined }, "/projectId", "required"],
  ["empty-roots", { sourceRoots: [] }, "/sourceRoots", "minItems"],
  ["relative-root", { sourceRoots: [{ id: "root", path: "relative" }] }, "/sourceRoots/0/path", "absolutePath"],
  ["empty-selections", { selectedPaths: [] }, "/selectedPaths", "minItems"],
  ["topic", { topic: { id: "topic" } }, "/topic/learningGoal", "required"],
  ["count", { requestedQuestionCount: 0 }, "/requestedQuestionCount", "minimum"],
  ["fractional-count", { requestedQuestionCount: 1.5 }, "/requestedQuestionCount", "type"],
  ["port", { server: { port: 65536 } }, "/server/port", "maximum"],
  ["host", { server: { host: "0.0.0.0" } }, "/server", "additionalProperties"],
  ["extension", { collectionConfig: { additionalExtensions: ["../x"] } }, "/collectionConfig/additionalExtensions/0", "pattern"],
  ["limit", { collectionConfig: { maxFiles: 100 } }, "/collectionConfig/maxFiles", "const"],
] as const)("rejects invalid %s configuration", async (name, patch, path, keyword) => {
  const result = await loadExample(name, patch);
  expect(result).toMatchObject({
    ok: false, stage: "config", issues: expect.arrayContaining([{ code: "schema_invalid", path, keyword }]),
  });
});

test("rejects duplicate root IDs and unknown selection roots", async () => {
  const [root] = fixtureConfig.sourceRoots;
  const result = await loadExample("bad-roots", {
    sourceRoots: [root, root],
    selectedPaths: [{ rootId: "missing-root", path: "source.md" }],
  });
  expect(result).toEqual({
    ok: false, stage: "config", issues: [
      { code: "duplicate_id", record: "sourceRoot", id: root.id, field: "id" },
      { code: "unknown_id", record: "project", id: fixtureConfig.projectId,
        field: "selectedPaths.rootId", relatedId: "missing-root" },
    ],
  });
});

test("rejects absolute selections and relative selections that escape their roots", async () => {
  const [root] = fixtureConfig.sourceRoots;
  const result = await loadExample("unsafe-selections", {
    selectedPaths: [
      { rootId: root.id, path: root.path },
      { rootId: root.id, path: "../outside.md" },
    ],
  });
  expect(result).toEqual({
    ok: false, stage: "config", issues: [
      { code: "schema_invalid", path: "/selectedPaths/0/path", keyword: "containedRelativePath" },
      { code: "schema_invalid", path: "/selectedPaths/1/path", keyword: "containedRelativePath" },
    ],
  });
});

test("rejects absolute, escaping, and overlapping output directories", async () => {
  const result = await loadExample("bad-output", {
    paths: { inputs: scratch, drafts: "../outside", published: "." },
  });
  expect(result).toEqual({
    ok: false, stage: "config", issues: ["inputs", "drafts", "published"].map((key) => ({
      code: "schema_invalid", path: `/paths/${key}`, keyword: "workspaceRelativePath",
    })),
  });

  const overlap = await loadExample("overlap-output", {
    paths: { inputs: "inputs", drafts: "published/drafts", published: "published" },
  });
  expect(overlap).toEqual({
    ok: false, stage: "config", issues: [
      { code: "schema_invalid", path: "/paths/published", keyword: "workspaceOverlap" },
    ],
  });
});

test("returns safe config diagnostics for read errors and malformed JSON", async () => {
  const file = join(scratch, "DUMMY-SECRET-CONFIG.json");
  const unreadable = await loadProjectConfig(file);
  if (unreadable.ok) throw new Error("Expected a read error.");
  expect(unreadable.issues).toEqual([{ code: "config_unreadable" }]);
  expect(formatValidationErrors(unreadable)).not.toContain("DUMMY-SECRET-CONFIG");

  await writeFile(file, '{"projectId": DUMMY-SECRET}');
  const malformed = await loadProjectConfig(file);
  if (malformed.ok) throw new Error("Expected a syntax error.");
  expect(malformed.issues).toEqual([{ code: "invalid_json" }]);
  expect(formatValidationErrors(malformed)).not.toContain("DUMMY-SECRET");
});
