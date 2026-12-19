import type { BigIntStats } from "node:fs";
import { lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { validationFailure, type ValidationResult } from "@quiz/core";
import { isContained } from "./path-scope.js";
import { sameEntry } from "./snapshot-files.js";
import { verifiedBytes, verifySnapshot } from "./snapshot-validation.js";
import { hasErrorCode } from "./source-git.js";

const stat = (path: string) => lstat(path, { bigint: true });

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
  let files: Awaited<ReturnType<typeof verifySnapshot>>["files"];
  try {
    const requested = resolve(snapshotPath);
    const identity = await stat(requested);
    snapshot = await realpath(requested);
    if (!identity.isDirectory() || !(await directoryIsCurrent(snapshot, identity))) return fail("restore_snapshot_invalid");
    ({ files } = await verifySnapshot(snapshot));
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
