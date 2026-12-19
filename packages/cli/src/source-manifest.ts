import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdtemp, open, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import draftSchema from "@quiz/core/schemas/draft.schema.json" with { type: "json" };
import { parseValidationJson, validationFailure, type SourceFile, type SourceSet, type ValidationResult, type ValidationStage } from "@quiz/core";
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

const ajv = new Ajv2020({ strict: true, ownProperties: true });
formats.default(ajv, ["date-time"]);
ajv.addSchema(draftSchema);
const draftDefs = `${draftSchema.$id}#/$defs`;
const validateManifest = ajv.compile<SourceManifest>({
  type: "object",
  required: ["sourceSet", "sourceFiles"],
  properties: {
    sourceSet: { $ref: `${draftDefs}/sourceSet` },
    sourceFiles: { type: "array", items: { $ref: `${draftDefs}/sourceFile` } },
  },
});

export async function readSourceManifest(config: ProjectConfig, stage: ValidationStage): Promise<ValidationResult<SourceManifest>> {
  let text: string;
  try {
    const inputs = await resolveWorkspaceDirectory(config, "inputs", false);
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
    if (!O_NOFOLLOW || !O_NONBLOCK) throw new Error("Unsupported manifest open.");
    const handle = await open(join(inputs, sourceManifestName), O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    try {
      if (!(await handle.stat()).isFile()) throw new Error("Manifest must be a regular file.");
      text = new TextDecoder("utf-8", { fatal: true }).decode(await handle.readFile());
    } finally {
      await handle.close();
    }
  } catch {
    return validationFailure(stage, [{ code: "source_manifest_unreadable" }]);
  }

  const parsed = parseValidationJson(text, stage);
  if (!parsed.ok) return parsed;
  if (!validateManifest(parsed.value)) {
    return validationFailure(stage, [{ code: "source_manifest_invalid" }]);
  }
  const { sourceSet, sourceFiles } = parsed.value;
  const rootIds = new Set(sourceSet.roots.map(({ id }) => id));
  const ids = new Set(sourceFiles.map(({ id }) => id));
  const paths = new Set(sourceFiles.map(({ rootId, path }) => JSON.stringify([rootId, path])));
  if (rootIds.size !== sourceSet.roots.length || ids.size !== sourceFiles.length
    || paths.size !== sourceFiles.length
    || sourceFiles.some(({ sourceSetId, rootId }) => sourceSetId !== sourceSet.id || !rootIds.has(rootId))) {
    return validationFailure(stage, [{ code: "source_manifest_invalid" }]);
  }
  return { ok: true, value: parsed.value };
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
