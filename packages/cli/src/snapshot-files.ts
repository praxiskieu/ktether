import { constants, type BigIntStats } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";

export const snapshotManifestName = "snapshot-manifest.json";

export interface SnapshotFile {
  path: string;
  sha256: string;
  sourceRootId?: string;
}

export function sameEntry(left: BigIntStats, right: BigIntStats) {
  return left.dev === right.dev && left.ino === right.ino;
}

function sameRevision(left: BigIntStats, right: BigIntStats) {
  return sameEntry(left, right) && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}

export async function readSnapshotFile(path: string) {
  const expected = await lstat(path, { bigint: true });
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  if (!expected.isFile() || !O_NOFOLLOW || !O_NONBLOCK || await realpath(path) !== path) {
    throw new Error("Unsafe snapshot file.");
  }

  const handle = await open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    if (!sameRevision(expected, await handle.stat({ bigint: true }))) throw new Error("Changed snapshot file.");
    if (await realpath(path) !== path) throw new Error("Unsafe snapshot file.");
    const bytes = await handle.readFile();
    if (!sameRevision(expected, await handle.stat({ bigint: true }))
      || !sameRevision(expected, await lstat(path, { bigint: true }))
      || await realpath(path) !== path) throw new Error("Changed snapshot file.");
    return bytes;
  } finally {
    await handle.close();
  }
}

