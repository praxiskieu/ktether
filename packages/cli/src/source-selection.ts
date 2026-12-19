import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readdir, realpath, type FileHandle } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { validationFailure, type SourcePathIssue, type SourceRoot, type ValidationResult } from "@quiz/core";
import { isContained, scopedPath } from "./path-scope.js";
import type { ProjectConfig } from "./project-config.js";

export interface ResolvedSourceFile {
  readonly rootId: string;
  readonly path: string;
  /** The caller owns and closes the returned read-only handle. */
  open(): Promise<ValidationResult<FileHandle>>;
}

export interface ResolvedSourceSelection {
  roots: SourceRoot[];
  selectedPaths: string[];
  files: ResolvedSourceFile[];
  skippedEntries: number;
}

interface RootState {
  root: SourceRoot;
  identity: BigIntStats;
  visited: Set<string>;
}

type SourcePathCode = SourcePathIssue["code"];

class SourcePathError extends Error {
  constructor(readonly code: SourcePathCode) {
    super(code);
  }
}

function sourceFailure(rootId: string, error: unknown) {
  const code = error instanceof SourcePathError ? error.code : "source_unreadable";
  return validationFailure("collect", [{ code, record: "sourceRoot", id: rootId }]);
}

function sameEntry(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

async function resolveRoot(configured: SourceRoot): Promise<RootState> {
  if (!isAbsolute(configured.path)) throw new SourcePathError("source_outside_root");
  // Strip trailing separators so lstat also detects a symlink spelled with a final slash.
  const path = resolve(configured.path);
  const initial = await lstat(path, { bigint: true });
  if (initial.isSymbolicLink()) throw new SourcePathError("source_symlink");
  if (!initial.isDirectory()) throw new SourcePathError("source_not_regular");

  const canonical = await realpath(path);
  const identity = await lstat(canonical, { bigint: true });
  const configuredNow = await lstat(path, { bigint: true });
  if (!identity.isDirectory() || !configuredNow.isDirectory()
    || !sameEntry(initial, identity) || !sameEntry(identity, configuredNow)) {
    throw new SourcePathError("source_path_changed");
  }
  return { root: { id: configured.id, path: canonical }, identity, visited: new Set() };
}

/** Checks each descendant component, since lstat alone only protects the final component. */
async function inspect(root: RootState, absolute: string): Promise<BigIntStats> {
  let current = root.root.path;
  if (!isContained(current, absolute)) throw new SourcePathError("source_outside_root");
  let stats = await lstat(current, { bigint: true });
  if (stats.isSymbolicLink()) throw new SourcePathError("source_symlink");
  if (!stats.isDirectory() || !sameEntry(root.identity, stats) || await realpath(current) !== current) {
    throw new SourcePathError("source_path_changed");
  }

  const path = relative(current, absolute);
  for (const segment of path === "" ? [] : path.split(sep)) {
    if (!stats.isDirectory()) throw new SourcePathError("source_not_regular");
    current = join(current, segment);
    stats = await lstat(current, { bigint: true });
    if (stats.isSymbolicLink()) throw new SourcePathError("source_symlink");
  }
  if (!stats.isDirectory() && !stats.isFile()) throw new SourcePathError("source_not_regular");
  if (!isContained(root.root.path, await realpath(absolute))) throw new SourcePathError("source_outside_root");
  return stats;
}

function resolvedFile(root: RootState, absolute: string, selected: BigIntStats): ResolvedSourceFile {
  return {
    rootId: root.root.id,
    path: relative(root.root.path, absolute),
    async open() {
      let handle: FileHandle | undefined;
      try {
        const before = await inspect(root, absolute);
        if (!before.isFile() || !sameEntry(selected, before)) throw new SourcePathError("source_path_changed");
        const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
        if (!O_NOFOLLOW || !O_NONBLOCK) throw new SourcePathError("source_open_unsupported");
        handle = await open(absolute, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
        const opened = await handle.stat({ bigint: true });
        const after = await inspect(root, absolute);
        if (!opened.isFile() || !sameEntry(selected, opened) || !sameEntry(opened, after)) {
          throw new SourcePathError("source_path_changed");
        }
        return { ok: true, value: handle };
      } catch (error) {
        await handle?.close().catch(() => undefined);
        return sourceFailure(root.root.id, error);
      }
    },
  };
}

async function walk(
  root: RootState, absolute: string, explicit: boolean, result: ResolvedSourceSelection,
): Promise<void> {
  // Inspect explicit selections even if they also appeared under a selected directory.
  if (!explicit && root.visited.has(absolute)) return;
  let stats: BigIntStats;
  try {
    stats = await inspect(root, absolute);
  } catch (error) {
    if (!explicit && error instanceof SourcePathError
      && (error.code === "source_symlink" || error.code === "source_not_regular")) {
      root.visited.add(absolute);
      result.skippedEntries++;
      return;
    }
    throw error;
  }
  if (root.visited.has(absolute)) return;
  root.visited.add(absolute);

  if (stats.isFile()) {
    result.files.push(resolvedFile(root, absolute, stats));
    return;
  }

  const names = await readdir(absolute);
  const after = await inspect(root, absolute);
  if (!after.isDirectory() || !sameEntry(stats, after)) throw new SourcePathError("source_path_changed");
  for (const name of names.sort()) {
    await walk(root, join(absolute, name), false, result);
  }
}

/** Resolves configured selections by root ID and inspects metadata without reading source bytes. */
export async function resolveSourceSelection(
  config: Pick<ProjectConfig, "projectId" | "sourceRoots" | "selectedPaths">,
): Promise<ValidationResult<ResolvedSourceSelection>> {
  const roots = new Map<string, RootState>();
  const result: ResolvedSourceSelection = { roots: [], selectedPaths: [], files: [], skippedEntries: 0 };
  for (const configured of config.sourceRoots) {
    if (roots.has(configured.id)) {
      return validationFailure("collect", [{ code: "duplicate_id", record: "sourceRoot", id: configured.id, field: "id" }]);
    }
    try {
      const state = await resolveRoot(configured);
      roots.set(state.root.id, state);
      result.roots.push({ ...state.root });
    } catch (error) {
      return sourceFailure(configured.id, error);
    }
  }

  const selectedPaths = new Set<string>();
  for (const selection of config.selectedPaths) {
    const root = roots.get(selection.rootId);
    if (!root) {
      return validationFailure("collect", [{
        code: "unknown_id", record: "project", id: config.projectId, field: "selectedPaths.rootId",
        relatedId: selection.rootId,
      }]);
    }
    try {
      const absolute = scopedPath(root.root.path, selection.path);
      if (absolute === undefined) throw new SourcePathError("source_outside_root");
      await walk(root, absolute, true, result);
      selectedPaths.add(absolute);
    } catch (error) {
      return sourceFailure(selection.rootId, error);
    }
  }

  result.selectedPaths = [...selectedPaths];
  return { ok: true, value: result };
}
