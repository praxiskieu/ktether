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
  visited: Map<string, SourcePathCode | null>;
}

type SourcePathCode = SourcePathIssue["code"];

export class SourcePathError extends Error {
  constructor(readonly code: SourcePathCode) {
    super(code);
  }
}

function sourceFailure(rootId: string, error: unknown, reportMissing = false) {
  let code: SourcePathCode = "source_unreadable";
  if (error instanceof SourcePathError) code = error.code;
  else if (reportMissing && error instanceof Error && "code" in error && error.code === "ENOENT") {
    code = "source_missing";
  }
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
  return { root: { id: configured.id, path: canonical }, identity, visited: new Map() };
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

async function openCheckedFile(root: RootState, absolute: string, selected: BigIntStats): Promise<FileHandle> {
  const before = await inspect(root, absolute);
  if (!before.isFile() || !sameEntry(selected, before)) throw new SourcePathError("source_path_changed");
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  if (!O_NOFOLLOW || !O_NONBLOCK) throw new SourcePathError("source_open_unsupported");
  const handle = await open(absolute, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const opened = await handle.stat({ bigint: true });
    const after = await inspect(root, absolute);
    if (!opened.isFile() || !sameEntry(selected, opened) || !sameEntry(opened, after)) {
      throw new SourcePathError("source_path_changed");
    }
    return handle;
  } catch (error) {
    await handle.close().catch(() => undefined);
    throw error;
  }
}

interface SourceSelectionPolicy {
  filesOnly?: boolean;
  expectedRootPaths?: ReadonlyMap<string, string>;
  reportMissing?: boolean;
  checkPath(absolute: string, directory: boolean): Promise<void>;
  acceptFile(rootId: string, path: string, openFile: () => Promise<FileHandle>): Promise<void>;
}

const skippable = new Set<SourcePathCode>(["source_symlink", "source_not_regular", "source_excluded", "source_unsupported"]);

async function walk(
  root: RootState,
  absolute: string,
  explicit: boolean,
  result: ResolvedSourceSelection,
  policy?: SourceSelectionPolicy,
): Promise<void> {
  const previous = root.visited.get(absolute);
  if (!explicit && previous !== undefined) return;
  if (explicit && previous) throw new SourcePathError(previous);

  let stats: BigIntStats;
  try {
    stats = await inspect(root, absolute);
    if (policy?.filesOnly && !stats.isFile()) throw new SourcePathError("source_not_regular");
    await policy?.checkPath(absolute, stats.isDirectory());
    if (previous === null) return;
    if (stats.isFile()) {
      const path = relative(root.root.path, absolute);
      const openFile = () => openCheckedFile(root, absolute, stats);
      await policy?.acceptFile(root.root.id, path, openFile);
      result.files.push({
        rootId: root.root.id,
        path,
        async open() {
          try {
            return { ok: true, value: await openFile() };
          } catch (error) {
            return sourceFailure(root.root.id, error, policy?.reportMissing);
          }
        },
      });
    }
    root.visited.set(absolute, null);
  } catch (error) {
    if (!explicit && error instanceof SourcePathError && skippable.has(error.code)) {
      root.visited.set(absolute, error.code);
      result.skippedEntries++;
      return;
    }
    throw error;
  }

  if (stats.isFile()) return;
  const names = await readdir(absolute);
  const after = await inspect(root, absolute);
  if (!after.isDirectory() || !sameEntry(stats, after)) throw new SourcePathError("source_path_changed");
  for (const name of names.sort()) {
    await walk(root, join(absolute, name), false, result, policy);
  }
}

type SelectionConfig = Pick<ProjectConfig, "projectId" | "sourceRoots" | "selectedPaths">;

/** Resolves configured selections by root ID and inspects metadata without reading source bytes. */
export function resolveSourceSelection(config: SelectionConfig): Promise<ValidationResult<ResolvedSourceSelection>> {
  return walkSourceSelection(config);
}

export async function walkSourceSelection(
  config: SelectionConfig,
  policy?: SourceSelectionPolicy,
): Promise<ValidationResult<ResolvedSourceSelection>> {
  const roots = new Map<string, RootState>();
  const result: ResolvedSourceSelection = { roots: [], selectedPaths: [], files: [], skippedEntries: 0 };
  for (const configured of config.sourceRoots) {
    if (roots.has(configured.id)) {
      return validationFailure("collect", [{ code: "duplicate_id", record: "sourceRoot", id: configured.id, field: "id" }]);
    }
    try {
      const state = await resolveRoot(configured);
      if (policy?.expectedRootPaths && policy.expectedRootPaths.get(configured.id) !== state.root.path) {
        throw new SourcePathError("source_path_changed");
      }
      roots.set(state.root.id, state);
      result.roots.push({ ...state.root });
    } catch (error) {
      return sourceFailure(configured.id, error, policy?.reportMissing);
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
      await walk(root, absolute, true, result, policy);
      selectedPaths.add(absolute);
    } catch (error) {
      return sourceFailure(selection.rootId, error, policy?.reportMissing);
    }
  }

  result.selectedPaths = [...selectedPaths];
  return { ok: true, value: result };
}
