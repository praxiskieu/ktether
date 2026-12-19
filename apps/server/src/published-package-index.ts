import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  formatValidationErrors,
  validationFailure,
  type PublishedQuizPackage,
  type ValidationFailure,
} from "@quiz/core";
import { validatePackageJson } from "@quiz/core/package-validation";

export interface PublishedPackageIndex {
  packages: ReadonlyMap<string, PublishedQuizPackage>;
  diagnostics: readonly ValidationFailure[];
}

async function checkDirectory(path: string, expected: BigIntStats) {
  const current = await lstat(path, { bigint: true });
  if (!current.isDirectory() || current.dev !== expected.dev || current.ino !== expected.ino) {
    throw new Error("Published directory changed.");
  }
}

async function readPackage(directory: string, identity: BigIntStats, filename: string) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  if (!O_NOFOLLOW || !O_NONBLOCK) throw new Error("Unsupported published package open.");
  const handle = await open(join(directory, filename), O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    await checkDirectory(directory, identity);
    if (!(await handle.stat()).isFile()) throw new Error("Expected a regular package file.");
    return new TextDecoder("utf-8", { fatal: true }).decode(await handle.readFile());
  } finally {
    await handle.close();
  }
}

/** Builds a snapshot using only the files in the configured published directory. */
export async function loadPublishedPackageIndex(publishedDirectory: string): Promise<PublishedPackageIndex> {
  const path = resolve(publishedDirectory);
  const packages = new Map<string, PublishedQuizPackage>();
  const diagnostics: ValidationFailure[] = [];
  const duplicates = new Set<string>();
  const directoryFailure = (): PublishedPackageIndex => ({
    packages: new Map(),
    diagnostics: [validationFailure("published", [{ code: "published_directory_unreadable" }])],
  });

  let identity: BigIntStats;
  try {
    identity = await lstat(path, { bigint: true });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { packages, diagnostics };
    }
    return directoryFailure();
  }
  if (!identity.isDirectory()) return directoryFailure();

  try {
    const directory = await realpath(path);
    await checkDirectory(directory, identity);
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

    for (const entry of entries) {
      const filename = entry.name;
      if (filename.startsWith(".") || !filename.endsWith(".json") || entry.isDirectory()) continue;

      let text: string;
      try {
        if (!entry.isFile()) throw new Error("Expected a regular package file.");
        text = await readPackage(directory, identity, filename);
      } catch {
        diagnostics.push(validationFailure("published", [
          { code: "published_file_unreadable", record: "publishedFile", id: filename },
        ]));
        continue;
      }

      const result = validatePackageJson(text, "published");
      if (!result.ok) {
        diagnostics.push(validationFailure("published", [
          { code: "published_file_invalid", record: "publishedFile", id: filename },
          ...result.issues,
        ]));
        continue;
      }

      const id = result.value.quiz.id;
      if (duplicates.has(id)) continue;
      if (packages.delete(id)) {
        duplicates.add(id);
        diagnostics.push(validationFailure("published", [
          { code: "published_quiz_duplicate", record: "quiz", id },
        ]));
      } else {
        packages.set(id, result.value);
      }
    }

    await checkDirectory(path, identity);
    return { packages, diagnostics };
  } catch {
    return directoryFailure();
  }
}

/** Loads a fresh snapshot on every call and reports new or recurring validation failures. */
export function createPublishedPackageReader(
  publishedDirectory: string,
  report: (diagnostic: string) => void,
) {
  const path = resolve(publishedDirectory);
  let previousDiagnostics = new Set<string>();

  return async function readPublishedPackages(): Promise<PublishedPackageIndex["packages"]> {
    const index = await loadPublishedPackageIndex(path);
    const diagnostics = new Set(index.diagnostics.map(formatValidationErrors));
    for (const diagnostic of diagnostics) {
      if (!previousDiagnostics.has(diagnostic)) report(diagnostic);
    }
    previousDiagnostics = diagnostics;
    return index.packages;
  };
}
