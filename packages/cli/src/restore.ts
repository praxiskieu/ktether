import type { BigIntStats } from "node:fs";
import { lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, posix, resolve } from "node:path";
import { validationFailure, type ValidationResult } from "@quiz/core";
import { isContained } from "./path-scope.js";
import { ensureLocalDirectory } from "./project-workspace.js";
import { readSnapshotFile, sameEntry, snapshotManifestName, type SnapshotFile } from "./snapshot-files.js";
import { hasErrorCode } from "./source-git.js";
import { fingerprintSourceBytes } from "./source-manifest.js";

interface RestoreFile extends SnapshotFile {
  output: string;
}

const stat = (path: string) => lstat(path, { bigint: true });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parentPaths(path: string): string[] {
  const parents: string[] = [];
  for (let parent = posix.dirname(path); parent !== "."; parent = posix.dirname(parent)) {
    parents.push(parent);
  }
  return parents;
}

function parseSnapshotFiles(bytes: Buffer): RestoreFile[] {
  const manifest: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!isRecord(manifest) || manifest.schemaVersion !== "1" || typeof manifest.snapshotId !== "string"
    || !manifest.snapshotId || typeof manifest.projectId !== "string" || !manifest.projectId.trim()
    || typeof manifest.createdAt !== "string" || new Date(manifest.createdAt).toISOString() !== manifest.createdAt
    || !Array.isArray(manifest.gitSources) || !Array.isArray(manifest.files) || !manifest.files.length) {
    throw new Error("Invalid snapshot manifest.");
  }

  const files = new Map<string, RestoreFile>();
  const outputs = new Set<string>();
  for (const entry of manifest.files as unknown[]) {
    if (!isRecord(entry) || typeof entry.path !== "string" || typeof entry.sha256 !== "string"
      || !/^sha256:[a-f0-9]{64}$/.test(entry.sha256)) throw new Error("Invalid snapshot entry.");

    const { path, sha256, sourceRootId } = entry;
    const parts = path.split("/");
    if (path.includes("\\") || path.includes("\0")
      || parts.some((part) => !part || part === "." || part === ".." || /^[a-z]:/i.test(part))) {
      throw new Error("Unsafe snapshot path.");
    }

    const [section, root, ...rest] = parts;
    let output: string;
    if (section === "workspace" && root && sourceRootId === undefined) {
      output = path.slice("workspace/".length);
    } else if (section === "recovery" && /^root-[1-9][0-9]*$/.test(root ?? "") && rest.length
      && typeof sourceRootId === "string" && sourceRootId.trim() && /\.mdx?$/i.test(path)) {
      output = path;
    } else {
      throw new Error("Invalid snapshot section.");
    }
    if (files.has(path) || outputs.has(output)) throw new Error("Duplicate snapshot entry.");
    files.set(path, { path, sha256, output });
    outputs.add(output);
  }

  for (const { path, output } of files.values()) {
    if (parentPaths(path).some((parent) => files.has(parent)) || parentPaths(output).some((parent) => outputs.has(parent))) {
      throw new Error("Conflicting snapshot entry.");
    }
  }
  return [...files.values()];
}

async function verifyInventory(snapshot: string, files: readonly RestoreFile[]): Promise<void> {
  const expectedFiles = new Set([snapshotManifestName, ...files.map(({ path }) => path)]);
  const expectedDirectories = new Set(files.flatMap(({ path }) => parentPaths(path)));
  const directories = [""];
  while (directories.length) {
    const relative = directories.pop()!;
    const directory = join(snapshot, relative);
    await ensureLocalDirectory(directory, false);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = posix.join(relative, entry.name);
      if (entry.isDirectory() && expectedDirectories.delete(path)) directories.push(path);
      else if (!entry.isFile() || !expectedFiles.delete(path)) throw new Error("Unexpected snapshot entry.");
    }
  }
  if (expectedFiles.size || expectedDirectories.size) throw new Error("Missing snapshot entry.");
}

async function verifiedBytes(snapshot: string, file: RestoreFile): Promise<Buffer> {
  const bytes = await readSnapshotFile(join(snapshot, file.path));
  if (fingerprintSourceBytes(bytes) !== file.sha256) throw new Error("Snapshot hash mismatch.");
  return bytes;
}

async function emptyDestination(path: string): Promise<BigIntStats | undefined> {
  const entry = await stat(path).catch((error: unknown) => {
    if (!hasErrorCode(error, "ENOENT")) throw error;
    return undefined;
  });
  if (entry && (!entry.isDirectory() || await realpath(path) !== path || (await readdir(path)).length)) {
    throw new Error("Restore destination is not empty.");
  }
  return entry;
}

async function directoryIsCurrent(path: string, expected: BigIntStats): Promise<boolean> {
  const entry = await stat(path);
  return entry.isDirectory() && sameEntry(entry, expected) && await realpath(path) === path;
}

/** Verifies a backup before restoring its files into a new or empty workspace. */
export async function restoreBackupSnapshot(
  snapshotPath: string, destinationPath: string,
): Promise<ValidationResult<{ fileCount: number }>> {
  const fail = (code: "restore_snapshot_invalid" | "restore_destination_invalid" | "restore_write_failed") =>
    validationFailure("restore", [{ code }]);

  let snapshot: string;
  let files: RestoreFile[];
  try {
    const requested = resolve(snapshotPath);
    const identity = await stat(requested);
    snapshot = await realpath(requested);
    if (!identity.isDirectory() || !(await directoryIsCurrent(snapshot, identity))) return fail("restore_snapshot_invalid");
    files = parseSnapshotFiles(await readSnapshotFile(join(snapshot, snapshotManifestName)));
    await verifyInventory(snapshot, files);
    for (const file of files) await verifiedBytes(snapshot, file);
  } catch {
    return fail("restore_snapshot_invalid");
  }

  let parent: string;
  let parentIdentity: BigIntStats;
  let destination: string;
  let destinationIdentity: BigIntStats | undefined;
  try {
    const requested = resolve(destinationPath);
    parent = await realpath(dirname(requested));
    parentIdentity = await stat(parent);
    destination = join(parent, basename(requested));
    if (!parentIdentity.isDirectory() || isContained(snapshot, destination) || isContained(destination, snapshot)) {
      return fail("restore_destination_invalid");
    }
    destinationIdentity = await emptyDestination(destination);
  } catch {
    return fail("restore_destination_invalid");
  }

  let temporary: string | undefined;
  let temporaryIdentity: BigIntStats | undefined;
  async function temporaryIsCurrent() {
    return temporary !== undefined && temporaryIdentity !== undefined
      && await directoryIsCurrent(parent, parentIdentity) && await directoryIsCurrent(temporary, temporaryIdentity);
  }

  try {
    if (!(await directoryIsCurrent(parent, parentIdentity))) return fail("restore_destination_invalid");
    temporary = await mkdtemp(join(parent, ".quiz-restore-"));
    temporaryIdentity = await stat(temporary);
    for (const file of files) {
      let bytes: Buffer;
      try {
        // Recheck while copying so a snapshot changed after verification cannot contribute different bytes.
        bytes = await verifiedBytes(snapshot, file);
      } catch {
        return fail("restore_snapshot_invalid");
      }
      if (!(await temporaryIsCurrent())) return fail("restore_destination_invalid");
      const path = join(temporary, file.output);
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, bytes, { flag: "wx", mode: 0o600, flush: true });
    }

    if (!(await temporaryIsCurrent())) return fail("restore_destination_invalid");
    try {
      const current = await emptyDestination(destination);
      if (destinationIdentity ? !current || !sameEntry(destinationIdentity, current) : current) {
        return fail("restore_destination_invalid");
      }
    } catch {
      return fail("restore_destination_invalid");
    }
    await rename(temporary, destination);
    temporary = undefined;
    return { ok: true, value: { fileCount: files.length } };
  } catch {
    return fail("restore_write_failed");
  } finally {
    if (temporary && await temporaryIsCurrent().catch(() => false)) {
      await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
