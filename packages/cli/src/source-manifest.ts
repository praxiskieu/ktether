import { createHash } from "node:crypto";
import { lstat, mkdtemp, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { validationFailure, type SourceFile, type SourceSet, type ValidationResult } from "@quiz/core";
import { resolveWorkspaceDirectory } from "./project-workspace.js";
import type { ProjectConfig } from "./project-config.js";
import { createSourceOriginLookup, hasErrorCode } from "./source-git.js";
import { collectSourceInputs } from "./source-inputs.js";

export interface SourceManifest {
  sourceSet: SourceSet;
  sourceFiles: SourceFile[];
}

export interface SourceManifestCollection {
  manifest: SourceManifest;
  manifestPath: string;
  totalBytes: number;
  skippedEntries: number;
}

export const sourceManifestName = "source-manifest.json";

export function fingerprintSourceBytes(bytes: Buffer): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

async function writeManifest(config: ProjectConfig, manifest: SourceManifest): Promise<string> {
  const directory = await resolveWorkspaceDirectory(config, "inputs", true);
  const destination = join(directory, sourceManifestName);
  try {
    if (!(await lstat(destination)).isFile()) throw new Error("Manifest destination is not a regular file.");
  } catch (error) {
    if (!hasErrorCode(error, "ENOENT")) throw error;
  }

  const temporaryDirectory = await mkdtemp(join(directory, ".source-manifest-"));
  try {
    const temporary = join(temporaryDirectory, "manifest.json");
    await writeFile(temporary, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600, flush: true });
    if (await realpath(directory) !== directory) throw new Error("Inputs directory changed.");
    await rename(temporary, destination);
    return destination;
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Collects selected inputs and replaces the manifest only after the complete write. */
export async function collectSourceManifest(config: ProjectConfig): Promise<ValidationResult<SourceManifestCollection>> {
  const collected = await collectSourceInputs(config);
  if (!collected.ok) return collected;

  const { roots, selectedPaths, files, totalBytes, skippedEntries } = collected.value;
  if (!roots[0] || !selectedPaths[0]) {
    return validationFailure("collect", [{ code: "schema_invalid", path: "/selectedPaths", keyword: "minItems" }]);
  }
  const sourceSet: SourceSet = {
    id: config.projectId,
    roots: [roots[0], ...roots.slice(1)],
    selectedPaths: [selectedPaths[0], ...selectedPaths.slice(1)],
    collectionConfig: config.collectionConfig,
  };
  const rootsById = new Map(roots.map((root) => [root.id, root.path]));
  const sourceFiles: SourceFile[] = [];
  const lookupOrigin = createSourceOriginLookup();

  for (const { rootId, path, bytes } of files) {
    let origin: Awaited<ReturnType<typeof lookupOrigin>>;
    try {
      // Source selection has already resolved each file under its canonical root.
      origin = await lookupOrigin(join(rootsById.get(rootId)!, path));
    } catch {
      return validationFailure("collect", [{ code: "source_git_head_failed", record: "sourceRoot", id: rootId }]);
    }

    const idHash = createHash("sha256").update(JSON.stringify([rootId, path]), "utf8").digest("hex");
    sourceFiles.push({
      id: `source-${idHash.slice(0, 32)}`,
      sourceSetId: sourceSet.id,
      rootId,
      path,
      version: fingerprintSourceBytes(bytes),
      ...origin,
    });
  }

  const manifest = { sourceSet, sourceFiles };
  try {
    const manifestPath = await writeManifest(config, manifest);
    return { ok: true, value: { manifest, manifestPath, totalBytes, skippedEntries } };
  } catch {
    return validationFailure("collect", [{ code: "source_manifest_write_failed" }]);
  }
}
