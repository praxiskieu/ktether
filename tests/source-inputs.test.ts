import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { collectSourceInputs, loadProjectConfig } from "../packages/cli/src/index.js";
import { formatValidationErrors } from "../packages/core/src/index.js";

const run = promisify(execFile);
const MiB = 1024 * 1024;
const marker = "DUMMY-SECRET-COLLECTION";
let project: string;
let root: string;

beforeEach(async () => {
  project = await mkdtemp(join(await realpath(tmpdir()), "quiz-source-inputs-"));
  root = join(project, "repo");
  await mkdir(root);
});

afterEach(async () => {
  if (project) await rm(project, { recursive: true, force: true });
});

async function source(path: string, data: string | Buffer) {
  const absolute = join(root, path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, data);
}

async function sparse(path: string, size: number) {
  const absolute = join(root, path);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, "");
  await truncate(absolute, size);
}

async function collect(paths = ["."], extra: Record<string, unknown> = {}) {
  const file = join(project, "quiz.config.json");
  await writeFile(file, JSON.stringify({
    projectId: "input-test",
    sourceRoots: [{ id: "repo", path: root }],
    selectedPaths: paths.map((path) => ({ rootId: "repo", path })),
    topic: { id: "test", product: "Synthetic", title: "Test", audience: "Engineering", learningGoal: "Test collection" },
    requestedQuestionCount: 1,
    paths: { inputs: "repo/work/inputs", drafts: "repo/work/drafts", published: "repo/work/published" },
    ...extra,
  }));
  const config = await loadProjectConfig(file);
  if (!config.ok) throw new Error(formatValidationErrors(config));
  return collectSourceInputs(config.value);
}

test("prunes credential, dependency, build, Git, and configured workspace paths before reading", async () => {
  await run("git", ["init", "--template=", "--initial-branch=main", "--quiet"], { cwd: root });
  const excluded = [
    ".env", ".env.local", ".git/data.md", ".aws/notes.md", ".ssh/notes.md", "private.pem",
    "certificate.KEY", "node_modules/large.md", "vendor/large.md", "dist/large.md",
    "build/large.md", "work/inputs/large.md", "work/drafts/large.md", "work/published/large.md",
  ];
  for (const path of excluded) await sparse(path, MiB + 1);
  await source("keep.MD", "small text");
  await source("asset.bin", marker);
  await source("readme.guide.txt2", "custom extension");

  const result = await collect(["."], { collectionConfig: { additionalExtensions: [".guide.txt2"] } });
  if (!result.ok) throw new Error(formatValidationErrors(result));

  expect(result.value.files.map(({ path, bytes }) => [path, bytes.toString()])).toEqual([
    ["keep.MD", "small text"], ["readme.guide.txt2", "custom extension"],
  ]);
  expect(result.value.skippedEntries).toBe(excluded.length + 1);
  expect(result.value.totalBytes).toBe(26);
});

test("fails an explicitly selected excluded file even if it was already skipped in a walk", async () => {
  await source(".env", marker);
  await source("readme.md", "text");
  const result = await collect([".", ".env"]);
  if (result.ok) throw new Error("Expected explicit credential file to fail.");
  expect(result).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_excluded", record: "sourceRoot", id: "repo" }],
  });
  expect(JSON.stringify(result)).not.toContain(marker);
  expect(formatValidationErrors(result)).not.toContain(root);
});

test("excludes a workspace target reached through a different path", async () => {
  await source("actual-work/large.md", marker);
  await symlink(join(root, "actual-work"), join(project, "alias"), "dir");
  const result = await collect(["actual-work"], {
    paths: { inputs: "alias", drafts: "drafts", published: "published" },
  });
  expect(result).toMatchObject({ ok: false, issues: [{ code: "source_excluded" }] });
});

test("uses Git ignore rules for descendants and explicit selections, including negations", async () => {
  await run("git", ["init", "--template=", "--initial-branch=main", "--quiet"], { cwd: root });
  await source(".gitignore", "*.draft.md\n!keep.draft.md\nignored/\n");
  await source("docs/.gitignore", "nested.md\n");
  await sparse("rejected.draft.md", MiB + 1);
  await sparse("docs/nested.md", MiB + 1);
  await sparse("ignored/large.md", MiB + 1);
  await source("keep.draft.md", "kept");
  await source("docs/visible.md", "visible");
  await run("git", ["add", "--force", "--", "rejected.draft.md"], { cwd: root });

  const result = await collect();
  if (!result.ok) throw new Error(formatValidationErrors(result));
  expect(result.value.files.map(({ path }) => path)).toEqual([join("docs", "visible.md"), "keep.draft.md"]);
  for (const path of ["rejected.draft.md", join("ignored", "large.md"), join("docs", "nested.md")]) {
    expect(await collect([path])).toMatchObject({ ok: false, issues: [{ code: "source_excluded" }] });
  }
});

test("keeps exact UTF-8 bytes and skips invalid encoding or binary text during a directory walk", async () => {
  const valid = Buffer.from("\ufeffRésumé\r\n", "utf8");
  await source("valid.md", valid);
  await source("invalid.md", Buffer.from([0xc3, 0x28]));
  await source("binary.md", Buffer.from([0x61, 0x00, 0x62]));
  await source("wrong.bin", "otherwise text");

  const result = await collect();
  if (!result.ok) throw new Error(formatValidationErrors(result));
  expect(result.value.files).toEqual([{ rootId: "repo", path: "valid.md", bytes: valid }]);
  expect(result.value.totalBytes).toBe(valid.length);
  expect(result.value.skippedEntries).toBe(3);

  for (const path of ["invalid.md", "binary.md", "wrong.bin"]) {
    expect(await collect([path])).toMatchObject({ ok: false, issues: [{ code: "source_unsupported" }] });
  }
});

test("accepts a 1 MiB file and rejects a file one byte over the limit without a partial result", async () => {
  await source("valid.md", Buffer.alloc(MiB, "a"));
  const atLimit = await collect();
  expect(atLimit).toMatchObject({ ok: true, value: { totalBytes: MiB } });

  await sparse("too-big.md", MiB + 1);
  const overLimit = await collect();
  expect(overLimit).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_file_too_large", record: "sourceRoot", id: "repo" }],
  });
});

test("counts unique files toward the 200-file limit across overlapping selections", async () => {
  for (let index = 0; index < 200; index++) {
    await source(`docs/${index}.md`, "x");
  }
  expect(await collect(["docs", "docs/0.md"]))
    .toMatchObject({ ok: true, value: { totalBytes: 200 } });

  await source("docs/extra.md", "x");
  expect(await collect(["docs"])).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_count_limit", record: "sourceRoot", id: "repo" }],
  });
});

test("accepts exactly 20 MiB of selected text and rejects additional bytes", async () => {
  const data = Buffer.alloc(MiB, "a");
  for (let index = 0; index < 20; index++) {
    await source(`docs/${index}.md`, data);
  }
  expect(await collect(["docs"])).toMatchObject({ ok: true, value: { totalBytes: 20 * MiB } });

  await source("docs/extra.md", "x");
  expect(await collect(["docs"])).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_total_limit", record: "sourceRoot", id: "repo" }],
  });
});
