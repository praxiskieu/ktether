import { randomUUID } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { lstat, mkdtemp, open, readdir, realpath, rename, rm, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parseValidationJson, validationFailure, type ValidationResult } from "@quiz/core";
import { validatePackageJson } from "@quiz/core/package-validation";
import { defaultBackupRetention, pruneBackupSnapshots, snapshotDirectoryIsCurrent, snapshotNamePrefix } from "./backup-retention.js";
import { isContained, scopedPath } from "./path-scope.js";
import { parseProjectConfig } from "./project-config.js";
import { ensureLocalDirectory, resolveWorkspaceDirectory } from "./project-workspace.js";
import { readSnapshotFile, sameEntry, snapshotManifestName, type SnapshotFile } from "./snapshot-files.js";
import { verifySnapshot } from "./snapshot-validation.js";
import { createSourceOriginLookup, hasErrorCode } from "./source-git.js";
import { collectSourceInputs } from "./source-inputs.js";
import { fingerprintSourceBytes, sourceManifestName } from "./source-manifest.js";

interface GitSource {
  rootId: string;
  rootPath: string;
  path: string;
  gitCommit: string | null;
}

export interface BackupSnapshot {
  snapshotId: string;
  snapshotPath: string;
  fileCount: number;
  prunedCount: number | null;
}

function parseJson(bytes: Buffer): unknown {
  const result = parseValidationJson(bytes.toString("utf8"), "backup");
  return result.ok ? result.value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordGitSources(document: unknown, gitSources: Map<string, GitSource>) {
  if (!isRecord(document) || !Array.isArray(document.sourceFiles) || !isRecord(document.sourceSet)
    || !Array.isArray(document.sourceSet.roots)) return;
  const roots = new Map<string, string>();
  for (const root of document.sourceSet.roots) {
    if (isRecord(root) && typeof root.id === "string" && typeof root.path === "string") roots.set(root.id, root.path);
  }
  for (const file of document.sourceFiles) {
    if (!isRecord(file) || file.kind !== "git" || typeof file.rootId !== "string" || typeof file.path !== "string") continue;
    const { rootId, path, gitCommit } = file;
    const rootPath = roots.get(rootId);
    if (rootPath === undefined || (gitCommit !== null
      && (typeof gitCommit !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(gitCommit)))) continue;
    const source = { rootId, rootPath, path, gitCommit };
    gitSources.set(JSON.stringify(source), source);
  }
}

function excludedBackupEntry(name: string) {
  return name.startsWith(".") || /(?:^|[._-])(?:credentials?|secrets?|tokens?|passwords?|history|histories|logs?)(?:[._-]|$)/i.test(name)
    || ["node_modules", "vendor", "dist", "build"].includes(name.toLowerCase());
}

async function listFiles(directory: string, recursive = false): Promise<string[]> {
  await ensureLocalDirectory(directory, false);
  const entries = await readdir(directory, { withFileTypes: true });
  await ensureLocalDirectory(directory, false);
  if (entries.some(({ name }) => name === ".git")) return [];

  const files: string[] = [];
  for (const entry of entries) {
    if (excludedBackupEntry(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isFile()) files.push(path);
    else if (recursive && entry.isDirectory()) files.push(...await listFiles(path, true));
  }
  return files.sort();
}

/** Publishes a hashed snapshot of an operator's selected quiz workspace. */
export async function createBackupSnapshot(
  destination: string, configPath = "quiz.config.json", retain = defaultBackupRetention,
): Promise<ValidationResult<BackupSnapshot>> {
  const fail = (code: "backup_input_unreadable" | "backup_destination_invalid" | "backup_write_failed"
    | "backup_retention_invalid" | "backup_write_conflict") =>
    validationFailure("backup", [{ code }]);
  if (!Number.isSafeInteger(retain) || retain < 1) return fail("backup_retention_invalid");

  let project: string;
  let configBytes: Buffer;
  let configText: string;
  const filename = basename(configPath);
  try {
    project = await realpath(dirname(resolve(configPath)));
    configBytes = await readSnapshotFile(join(project, filename));
    configText = new TextDecoder("utf-8", { fatal: true }).decode(configBytes);
  } catch {
    return fail("backup_input_unreadable");
  }
  const loaded = parseProjectConfig(configText, join(project, filename));
  if (!loaded.ok) return loaded;
  const config = loaded.value;

  let target: string;
  let targetIdentity: BigIntStats;
  let sourceRoots: Map<string, string>;
  try {
    const requested = await lstat(resolve(destination), { bigint: true });
    target = await realpath(destination);
    targetIdentity = await lstat(target, { bigint: true });
    if (!requested.isDirectory() || !targetIdentity.isDirectory() || !sameEntry(requested, targetIdentity)) {
      return fail("backup_destination_invalid");
    }
    sourceRoots = new Map(await Promise.all(config.sourceRoots.map(async ({ id, path }) => [id, await realpath(path)] as const)));
    if (isContained(project, target) || [...sourceRoots.values()].some((root) => isContained(root, target))) {
      return fail("backup_destination_invalid");
    }
  } catch {
    return fail("backup_destination_invalid");
  }

  const lookupOrigin = createSourceOriginLookup();
  const sources = await collectSourceInputs(config, {
    expectedRootPaths: sourceRoots,
    async includeFile(rootId, path) {
      if (!/\.mdx?$/i.test(path) || path.split(sep).some(excludedBackupEntry)) return false;
      return (await lookupOrigin(join(sourceRoots.get(rootId)!, path))).kind === "markdown";
    },
  });
  if (!sources.ok) return sources;

  const lockKey = fingerprintSourceBytes(Buffer.from(config.projectId)).slice("sha256:".length);
  const lockPath = join(target, `.quiz-backup-${lockKey}.lock`);
  let lock: Awaited<ReturnType<typeof open>> | undefined;
  const gitSources = new Map<string, GitSource>();
  const files: SnapshotFile[] = [];
  let temporary: string | undefined;
  let temporaryIdentity: BigIntStats | undefined;
  let phase: "backup_input_unreadable" | "backup_write_failed" = "backup_write_failed";

  async function targetIsCurrent() {
    return snapshotDirectoryIsCurrent(target, targetIdentity);
  }

  async function temporaryIsCurrent() {
    if (!temporary || !temporaryIdentity || !(await targetIsCurrent())) return false;
    const current = await lstat(temporary, { bigint: true });
    return current.isDirectory() && sameEntry(current, temporaryIdentity) && await realpath(temporary) === temporary;
  }

  try {
    if (!(await targetIsCurrent())) return fail("backup_destination_invalid");
    temporary = await mkdtemp(join(target, ".quiz-backup-"));
    temporaryIdentity = await lstat(temporary, { bigint: true });
    const output = temporary;

    async function save(path: string, bytes: Buffer, sourceRootId?: string) {
      phase = "backup_write_failed";
      const destinationPath = scopedPath(output, path);
      if (!destinationPath || !(await temporaryIsCurrent())) throw new Error("Unsafe backup output.");
      let directory = output;
      for (const segment of relative(output, dirname(destinationPath)).split(sep)) {
        directory = join(directory, segment);
        await ensureLocalDirectory(directory, true);
      }
      await writeFile(destinationPath, bytes, { flag: "wx", mode: 0o600, flush: true });
      files.push({ path: path.split(sep).join("/"), sha256: fingerprintSourceBytes(bytes),
        ...(sourceRootId === undefined ? {} : { sourceRootId }) });
      phase = "backup_input_unreadable";
    }

    async function saveProjectFile(path: string, stage: "manifest" | "draft" | "published" | "instructions") {
      const bytes = await readSnapshotFile(path);
      if (stage === "draft" || stage === "manifest") {
        const document = parseJson(bytes);
        if (stage === "draft" && !/\.(?:draft|reviewed)\.json$/i.test(path)
          && !(isRecord(document) && isRecord(document.quiz) && Array.isArray(document.questions))) return;
        recordGitSources(document, gitSources);
      }
      if (stage === "published") {
        const checked = validatePackageJson(bytes.toString("utf8"), "published");
        if (!checked.ok) return;
        recordGitSources(checked.value, gitSources);
      }
      await save(join("workspace", relative(project, path)), bytes);
    }

    await save(join("workspace", filename), configBytes);
    for (const key of ["inputs", "drafts", "published"] as const) {
      let directory: string;
      try {
        directory = await resolveWorkspaceDirectory(config, key, false);
      } catch (error) {
        if (hasErrorCode(error, "ENOENT")) continue;
        throw error;
      }
      for (const path of await listFiles(directory, key === "drafts")) {
        if (key === "inputs") {
          if (basename(path) === sourceManifestName) await saveProjectFile(path, "manifest");
        } else if (path.toLowerCase().endsWith(".json")) {
          await saveProjectFile(path, key === "drafts" ? "draft" : "published");
        }
      }
    }

    const instructions = join(project, "instructions");
    const instructionFiles = await listFiles(instructions).catch((error: unknown) => {
      if (hasErrorCode(error, "ENOENT")) return [];
      throw error;
    });
    for (const path of instructionFiles) {
      if (/^authoring-v[0-9]+\.md$/i.test(basename(path))) await saveProjectFile(path, "instructions");
    }

    const rootNumbers = new Map(config.sourceRoots.map(({ id }, index) => [id, index + 1]));
    for (const source of sources.value.files) {
      const path = join("recovery", `root-${rootNumbers.get(source.rootId)}`, source.path);
      await save(path, source.bytes, source.rootId);
    }

    phase = "backup_write_failed";
    if (!(await temporaryIsCurrent())) return fail("backup_write_failed");
    try {
      lock = await open(lockPath, "wx", 0o600);
    } catch (error) {
      if (hasErrorCode(error, "EEXIST")) return fail("backup_write_conflict");
      throw error;
    }
    const createdAt = new Date().toISOString();
    const snapshotId = snapshotNamePrefix(config.projectId, createdAt) + randomUUID();
    const snapshotPath = join(target, snapshotId);
    const manifest = { schemaVersion: "1", snapshotId, projectId: config.projectId, createdAt, files,
      gitSources: [...gitSources.values()] };
    await writeFile(join(temporary, snapshotManifestName), JSON.stringify(manifest, null, 2) + "\n", {
      flag: "wx", mode: 0o600, flush: true,
    });
    await verifySnapshot(temporary);
    if (!(await temporaryIsCurrent())) return fail("backup_write_failed");
    await rename(temporary, snapshotPath);
    temporary = undefined;
    const prunedCount = await pruneBackupSnapshots(target, targetIdentity, config.projectId, snapshotId, retain)
      .catch(() => null);
    return { ok: true, value: { snapshotId, snapshotPath, fileCount: files.length, prunedCount } };
  } catch {
    return fail(phase);
  } finally {
    if (lock) {
      const identity = await lock.stat({ bigint: true }).catch(() => undefined);
      await lock.close().catch(() => undefined);
      if (identity && await targetIsCurrent().catch(() => false)) {
        const current = await lstat(lockPath, { bigint: true }).catch(() => undefined);
        if (current && sameEntry(current, identity)) await unlink(lockPath).catch(() => undefined);
      }
    }
    if (temporary && await temporaryIsCurrent().catch(() => false)) {
      await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
