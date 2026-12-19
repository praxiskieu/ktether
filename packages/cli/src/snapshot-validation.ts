import { readdir } from "node:fs/promises";
import { join, posix } from "node:path";
import { ensureLocalDirectory } from "./project-workspace.js";
import { readSnapshotFile, snapshotManifestName, type SnapshotFile } from "./snapshot-files.js";
import { fingerprintSourceBytes } from "./source-manifest.js";

interface RestoreFile extends SnapshotFile {
  output: string;
}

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

function parseSnapshotManifest(bytes: Buffer) {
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
  return { snapshotId: manifest.snapshotId, projectId: manifest.projectId, createdAt: manifest.createdAt,
    files: [...files.values()] };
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

export async function verifiedBytes(snapshot: string, file: RestoreFile): Promise<Buffer> {
  const bytes = await readSnapshotFile(join(snapshot, file.path));
  if (fingerprintSourceBytes(bytes) !== file.sha256) throw new Error("Snapshot hash mismatch.");
  return bytes;
}

export async function verifySnapshot(snapshot: string) {
  const manifest = parseSnapshotManifest(await readSnapshotFile(join(snapshot, snapshotManifestName)));
  await verifyInventory(snapshot, manifest.files);
  for (const file of manifest.files) await verifiedBytes(snapshot, file);
  return manifest;
}
