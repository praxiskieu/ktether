import type { BigIntStats } from "node:fs";
import { lstat, mkdtemp, readdir, realpath, rename, rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { sameEntry } from "./snapshot-files.js";
import { verifySnapshot } from "./snapshot-validation.js";

export const defaultBackupRetention = 5;

export function snapshotProjectLabel(projectId: string): string {
  return projectId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48);
}

export function snapshotNamePrefix(projectId: string, createdAt: string): string {
  return `${createdAt.replace(/[:.]/g, "-")}-${snapshotProjectLabel(projectId)}-`;
}

const timestampPrefix = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-/;
const uuidSuffix = /-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

interface EligibleSnapshot {
  id: string;
  createdAt: string;
  identity: BigIntStats;
}

export async function snapshotDirectoryIsCurrent(path: string, expected: BigIntStats): Promise<boolean> {
  const entry = await lstat(path, { bigint: true });
  return entry.isDirectory() && sameEntry(entry, expected) && await realpath(path) === path;
}

async function eligibleSnapshots(target: string, projectId: string): Promise<EligibleSnapshot[]> {
  const candidates: EligibleSnapshot[] = [];
  for (const entry of await readdir(target, { withFileTypes: true })) {
    const timestamp = timestampPrefix.exec(entry.name);
    const uuid = uuidSuffix.exec(entry.name);
    if (!entry.isDirectory() || !timestamp || !uuid
      || entry.name.slice(timestamp[0].length, uuid.index) !== snapshotProjectLabel(projectId)) continue;

    const path = join(target, entry.name);
    try {
      const identity = await lstat(path, { bigint: true });
      if (!(await snapshotDirectoryIsCurrent(path, identity))) continue;
      const manifest = await verifySnapshot(path);
      if (manifest.projectId === projectId && manifest.snapshotId === entry.name
        && entry.name === snapshotNamePrefix(projectId, manifest.createdAt) + uuid[0].slice(1)
        && await snapshotDirectoryIsCurrent(path, identity)) {
        candidates.push({ id: entry.name, createdAt: manifest.createdAt, identity });
      }
    } catch {
      // Incomplete, corrupt, or inaccessible directories cannot count toward retention.
    }
  }
  return candidates;
}

async function removeSnapshot(
  target: string, targetIdentity: BigIntStats, snapshot: EligibleSnapshot,
): Promise<void> {
  const path = join(target, snapshot.id);
  if (!(await snapshotDirectoryIsCurrent(target, targetIdentity))
    || !(await snapshotDirectoryIsCurrent(path, snapshot.identity))) {
    throw new Error("Backup directory changed during retention.");
  }

  const quarantine = await mkdtemp(join(target, ".quiz-prune-"));
  const quarantineIdentity = await lstat(quarantine, { bigint: true });
  async function quarantineIsCurrent() {
    return await snapshotDirectoryIsCurrent(target, targetIdentity)
      && await snapshotDirectoryIsCurrent(quarantine, quarantineIdentity);
  }
  try {
    const retired = join(quarantine, "snapshot");
    if (!(await quarantineIsCurrent()) || !(await snapshotDirectoryIsCurrent(path, snapshot.identity))) {
      throw new Error("Backup directory changed during retention.");
    }
    await rename(path, retired);
    if (!(await quarantineIsCurrent()) || !(await snapshotDirectoryIsCurrent(retired, snapshot.identity))) {
      throw new Error("Backup directory changed during retention.");
    }
    await rm(retired, { recursive: true });
  } finally {
    if (await quarantineIsCurrent().catch(() => false)) {
      await rmdir(quarantine).catch(() => undefined);
    }
  }
}

/** Applies retention while the caller holds the project's backup lock. */
export async function pruneBackupSnapshots(
  target: string, targetIdentity: BigIntStats, projectId: string, newestId: string, retain: number,
): Promise<number> {
  if (!(await snapshotDirectoryIsCurrent(target, targetIdentity))) throw new Error("Backup destination changed.");
  const candidates = await eligibleSnapshots(target, projectId);
  candidates.sort((left, right) => right.createdAt.localeCompare(left.createdAt)
    || Number(right.id === newestId) - Number(left.id === newestId) || right.id.localeCompare(left.id));
  if (!candidates.slice(0, retain).some(({ id }) => id === newestId)) {
    throw new Error("New snapshot did not verify or its timestamp predates the retention window.");
  }
  const expired = candidates.slice(retain);
  for (const snapshot of expired) await removeSnapshot(target, targetIdentity, snapshot);
  return expired.length;
}
