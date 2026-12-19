import { constants, type BigIntStats } from "node:fs";
import { lstat, mkdtemp, open, readFile, realpath, rename, rm, unlink, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseValidationJson, validationFailure, type PublishedQuizPackage, type ValidationResult } from "@quiz/core";
import { validatePackageJson, validateReviewedPackage } from "@quiz/core/package-validation";
import { prepareApprovedExport } from "./export-projection.js";
import { loadProjectConfig } from "./project-config.js";
import { resolveWorkspaceDirectory } from "./project-workspace.js";
import { hasErrorCode } from "./source-git.js";

interface PublishOptions {
  configPath?: string;
  out?: string;
}

export interface PublishedExport {
  packagePath: string;
  package: PublishedQuizPackage;
}

function sameEntry(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function sameRevision(left: BigIntStats | undefined, right: BigIntStats | undefined): boolean {
  if (!left || !right) return left === right;
  return sameEntry(left, right) && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}

async function destinationRevision(path: string): Promise<BigIntStats | undefined> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (!hasErrorCode(error, "ENOENT")) throw error;
  }
}

async function readPreviousPackage(
  destination: string, revision: BigIntStats | undefined,
): Promise<ValidationResult<unknown>> {
  if (!revision) return { ok: true, value: undefined };
  if (!revision.isFile()) return validationFailure("export", [{ code: "export_destination_unsafe" }]);

  try {
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
    if (!O_NOFOLLOW || !O_NONBLOCK) throw new Error("Unsupported package open.");
    const handle = await open(destination, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    try {
      const opened = await handle.stat({ bigint: true });
      if (!opened.isFile() || !sameRevision(revision, opened)) {
        return validationFailure("export", [{ code: "export_destination_changed" }]);
      }
      const bytes = await handle.readFile();
      if (!sameRevision(revision, await destinationRevision(destination))) {
        return validationFailure("export", [{ code: "export_destination_changed" }]);
      }
      return parseValidationJson(new TextDecoder("utf-8", { fatal: true }).decode(bytes), "published");
    } finally {
      await handle.close();
    }
  } catch {
    return validationFailure("export", [{ code: "export_destination_unsafe" }]);
  }
}

/** Prepares and atomically publishes a single reviewed quiz in its configured output directory. */
export async function publishApprovedPackage(
  input: unknown, { configPath, out }: PublishOptions = {},
): Promise<ValidationResult<PublishedExport>> {
  const reviewed = validateReviewedPackage(input);
  if (!reviewed.ok) return reviewed;

  const id = reviewed.value.quiz.id;
  if (id.length > 120 || !/^[A-Za-z0-9]/.test(id) || /[^A-Za-z0-9._-]/.test(id)) {
    return validationFailure("export", [{ code: "export_unsafe_filename" }]);
  }
  const loaded = await loadProjectConfig(configPath);
  if (!loaded.ok) return loaded;
  const config = loaded.value;
  const filename = `${id}.json`;
  const failWrite = () => validationFailure("export", [{ code: "export_write_failed" }]);

  let directory: string;
  let directoryIdentity: BigIntStats;
  let lock: Awaited<ReturnType<typeof open>>;
  let lockPath: string;
  try {
    const project = await realpath(config.projectDirectory);
    const canonicalOutput = join(project, relative(config.projectDirectory, config.paths.published));
    if (out !== undefined && resolve(out) !== config.paths.published && resolve(out) !== canonicalOutput) {
      return validationFailure("export", [{ code: "export_output_outside_published" }]);
    }
    directory = await resolveWorkspaceDirectory(config, "published", true);
    directoryIdentity = await lstat(directory, { bigint: true });
    lockPath = join(directory, `.${filename}.export-lock`);
    lock = await open(lockPath, "wx", 0o600);
  } catch (error) {
    return hasErrorCode(error, "EEXIST")
      ? validationFailure("export", [{ code: "export_write_conflict" }])
      : failWrite();
  }

  let temporaryDirectory: string | undefined;
  try {
    const packagePath = join(directory, filename);
    const previousRevision = await destinationRevision(packagePath);
    const previous = await readPreviousPackage(packagePath, previousRevision);
    if (!previous.ok) return previous;

    const prepared = await prepareApprovedExport(reviewed.value, { configPath, previousPackage: previous.value });
    if (!prepared.ok) return prepared;

    temporaryDirectory = await mkdtemp(join(directory, ".export-"));
    const temporary = join(temporaryDirectory, "package.tmp");
    const text = JSON.stringify(prepared.value, null, 2) + "\n";
    await writeFile(temporary, text, { flag: "wx", mode: 0o600, flush: true });
    const written = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(temporary));
    const checked = validatePackageJson(written, "published");
    if (!checked.ok) return checked;
    if (written !== text) return failWrite();

    const currentDirectory = await lstat(directory, { bigint: true });
    if (!currentDirectory.isDirectory() || !sameEntry(directoryIdentity, currentDirectory)
      || await realpath(directory) !== directory
      || !sameRevision(previousRevision, await destinationRevision(packagePath))) {
      return validationFailure("export", [{ code: "export_destination_changed" }]);
    }
    await rename(temporary, packagePath);
    return { ok: true, value: { packagePath, package: checked.value } };
  } catch {
    return failWrite();
  } finally {
    await lock.close().catch(() => undefined);
    // Avoid deleting entries from a replacement output directory.
    const currentDirectory = await lstat(directory, { bigint: true }).catch(() => undefined);
    if (currentDirectory?.isDirectory() && sameEntry(directoryIdentity, currentDirectory)
      && await realpath(directory).catch(() => undefined) === directory) {
      if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
      await unlink(lockPath).catch(() => undefined);
    }
  }
}
