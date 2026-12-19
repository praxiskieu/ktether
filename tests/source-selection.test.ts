import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { resolveSourceSelection, type ResolvedSourceFile } from "../packages/cli/src/index.js";
import { formatValidationErrors } from "../packages/core/src/index.js";

const run = promisify(execFile);
let directory: string;
let left: string;
let right: string;
let outside: string;

beforeEach(async () => {
  directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-paths-"));
  left = join(directory, "repo");
  right = join(directory, "repo-second");
  outside = join(directory, "repo-outside");
  for (const [path, text] of [[left, "left"], [right, "right"], [outside, "unselected"]]) {
    await mkdir(join(path, "docs"), { recursive: true });
    await writeFile(join(path, "docs", "retry.md"), text);
  }
});

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

function roots() {
  return [{ id: "left", path: left }, { id: "right", path: right }];
}

function selection(rootId: string, path: string) {
  // Only the root ID and relative selection authorize a path.
  return { rootId, path, absolutePath: join(outside, "docs", "retry.md") };
}

function resolve(...selectedPaths: ReturnType<typeof selection>[]) {
  return resolveSourceSelection({ projectId: "path-test", sourceRoots: roots(), selectedPaths });
}

async function read(source: ResolvedSourceFile) {
  const opened = await source.open();
  if (!opened.ok) throw new Error(formatValidationErrors(opened));
  try {
    return await opened.value.readFile("utf8");
  } finally {
    await opened.value.close();
  }
}

test("keeps same-name files in two roots separate and deduplicates overlapping selections within a root", async () => {
  const path = join("docs", "retry.md");
  const result = await resolve(selection("left", "docs"), selection("left", path), selection("right", path));
  if (!result.ok) throw new Error(formatValidationErrors(result));

  expect(result.value.roots).toEqual(roots());
  expect(result.value.selectedPaths).toEqual([join(left, "docs"), join(left, path), join(right, path)]);
  expect(result.value.files.map(({ rootId, path }) => ({ rootId, path }))).toEqual([
    { rootId: "left", path }, { rootId: "right", path },
  ]);
  expect(await Promise.all(result.value.files.map(read))).toEqual(["left", "right"]);
});

test("skips directory, file, and broken symlinks found beneath a selected directory", async () => {
  const docs = join(left, "docs");
  await symlink(join(outside, "docs"), join(docs, "outside"), "dir");
  await symlink(join(docs, "retry.md"), join(docs, "alias.md"), "file");
  await symlink(join(docs, "missing.md"), join(docs, "dangling.md"), "file");

  const result = await resolve(selection("left", "docs"));
  if (!result.ok) throw new Error(formatValidationErrors(result));
  expect(result.value.skippedEntries).toBe(3);
  expect(result.value.files.map(({ path }) => path)).toEqual([join("docs", "retry.md")]);
  expect(await read(result.value.files[0]!)).toBe("left");
});

test("rejects a symlink root even with a trailing directory separator", async () => {
  const alias = join(directory, "alias");
  await symlink(left, alias, "dir");
  const result = await resolveSourceSelection({
    projectId: "path-test",
    sourceRoots: [{ id: "left", path: `${alias}/` }],
    selectedPaths: [selection("left", ".")],
  });
  expect(result).toEqual({
    ok: false, stage: "collect", issues: [{ code: "source_symlink", record: "sourceRoot", id: "left" }],
  });
});

test("rejects symlink selections, including symlinks in an intermediate component", async () => {
  await symlink(join(left, "docs", "retry.md"), join(left, "alias.md"), "file");
  await symlink(join(outside, "docs"), join(left, "outside"), "dir");
  for (const path of ["alias.md", join("outside", "retry.md")]) {
    expect(await resolve(selection("left", path))).toMatchObject({
      ok: false, issues: [{ code: "source_symlink", id: "left" }],
    });
  }
});

test("rejects absolute selections and traversal into a sibling with a matching root prefix", async () => {
  for (const path of [join(outside, "docs", "retry.md"), join("..", "repo-outside", "docs", "retry.md")]) {
    expect(await resolve(selection("left", path))).toMatchObject({
      ok: false, issues: [{ code: "source_outside_root", id: "left" }],
    });
  }
});

test("rejects an explicitly selected FIFO and skips it during a directory walk", async () => {
  await run("mkfifo", [join(left, "docs", "fifo")]);
  expect(await resolve(selection("left", join("docs", "fifo")))).toMatchObject({
    ok: false, issues: [{ code: "source_not_regular", id: "left" }],
  });
  const result = await resolve(selection("left", "docs"));
  if (!result.ok) throw new Error(formatValidationErrors(result));
  expect(result.value.skippedEntries).toBe(1);
  expect(result.value.files.map(({ path }) => path)).toEqual([join("docs", "retry.md")]);
});

test("rejects a regular file configured as a root", async () => {
  const result = await resolveSourceSelection({
    projectId: "path-test",
    sourceRoots: [{ id: "left", path: join(left, "docs", "retry.md") }],
    selectedPaths: [selection("left", ".")],
  });
  expect(result).toMatchObject({ ok: false, issues: [{ code: "source_not_regular", id: "left" }] });
});

test.each(["leaf", "ancestor", "root"] as const)("rechecks containment when the %s is replaced with a symlink", async (kind) => {
  const result = await resolve(selection("left", join("docs", "retry.md")));
  if (!result.ok) throw new Error(formatValidationErrors(result));

  const paths = {
    leaf: [join(left, "docs", "retry.md"), join(outside, "docs", "retry.md"), "file"],
    ancestor: [join(left, "docs"), join(outside, "docs"), "dir"],
    root: [left, outside, "dir"],
  } as const;
  const [original, target, type] = paths[kind];
  await rename(original, join(directory, "original"));
  await symlink(target, original, type);

  expect(await result.value.files[0]!.open()).toMatchObject({
    ok: false, issues: [{ code: "source_symlink", id: "left" }],
  });
});

test("rejects a different regular file put in place after discovery", async () => {
  const path = join("docs", "retry.md");
  const result = await resolve(selection("left", path));
  if (!result.ok) throw new Error(formatValidationErrors(result));

  await rename(join(left, path), join(directory, "original"));
  await writeFile(join(left, path), "replacement");
  expect(await result.value.files[0]!.open()).toMatchObject({
    ok: false, issues: [{ code: "source_path_changed", id: "left" }],
  });
});
