import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, mkdtemp, open, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { parseValidationJson, validationFailure, type ValidationResult } from "@quiz/core";
import draftSchema from "@quiz/core/schemas/draft.schema.json" with { type: "json" };
import type { ProjectConfig } from "./project-config.js";
import { ensureLocalDirectory, resolveWorkspaceDirectory } from "./project-workspace.js";
import { collectSourceInputs, type CollectedSourceInputs } from "./source-inputs.js";
import { fingerprintSourceBytes, sourceManifestName, type SourceManifest } from "./source-manifest.js";

export interface StagedSourceReference {
  sourceFileId: string;
  sourceVersion: string;
  stagedFile: string;
}

export interface StagedSourceRun {
  runId: string;
  inputDirectory: string;
  draftDirectory: string;
  mappingPath: string;
  sources: StagedSourceReference[];
}

interface VerifiedSource {
  reference: StagedSourceReference;
  originalPath: string;
  bytes: Buffer;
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

async function readManifest(inputs: string): Promise<ValidationResult<SourceManifest>> {
  let text: string;
  try {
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
    return validationFailure("stage", [{ code: "source_manifest_unreadable" }]);
  }

  const parsed = parseValidationJson(text, "stage");
  if (!parsed.ok) return parsed;
  if (!validateManifest(parsed.value)) {
    return validationFailure("stage", [{ code: "source_manifest_invalid" }]);
  }
  const { sourceSet, sourceFiles } = parsed.value;
  const ids = new Set(sourceFiles.map(({ id }) => id));
  const paths = new Set(sourceFiles.map(({ rootId, path }) => JSON.stringify([rootId, path])));
  if (ids.size !== sourceFiles.length || paths.size !== sourceFiles.length
    || sourceFiles.some(({ sourceSetId }) => sourceSetId !== sourceSet.id)) {
    return validationFailure("stage", [{ code: "source_manifest_invalid" }]);
  }
  return { ok: true, value: parsed.value };
}

function verifySources(
  config: ProjectConfig, manifest: SourceManifest, collected: CollectedSourceInputs,
): VerifiedSource[] | undefined {
  const { id, roots, selectedPaths, collectionConfig } = manifest.sourceSet;
  if (id !== config.projectId || !isDeepStrictEqual(roots, collected.roots)
    || !isDeepStrictEqual(selectedPaths, collected.selectedPaths)
    || !isDeepStrictEqual(collectionConfig, config.collectionConfig)
    || manifest.sourceFiles.length !== collected.files.length) {
    return undefined;
  }

  const current = new Map(collected.files.map((file) => [JSON.stringify([file.rootId, file.path]), file]));
  const rootPaths = new Map(collected.roots.map((root) => [root.id, root.path]));
  const verified: VerifiedSource[] = [];
  for (const [index, source] of manifest.sourceFiles.entries()) {
    const file = current.get(JSON.stringify([source.rootId, source.path]));
    if (!file || fingerprintSourceBytes(file.bytes) !== source.version) return undefined;

    const extension = extname(file.path).toLowerCase();
    const stagedFile = `${String(index + 1).padStart(3, "0")}${/^\.[a-z0-9]{1,12}$/.test(extension) ? extension : ".txt"}`;
    verified.push({
      reference: { sourceFileId: source.id, sourceVersion: source.version, stagedFile },
      originalPath: join(rootPaths.get(file.rootId)!, file.path),
      bytes: file.bytes,
    });
  }
  return verified;
}

async function writeRun(config: ProjectConfig, inputs: string, verified: VerifiedSource[]): Promise<StagedSourceRun> {
  const drafts = await resolveWorkspaceDirectory(config, "drafts", true);
  const staging = join(inputs, "staging");
  await ensureLocalDirectory(staging, true);
  const runId = randomUUID();
  const runDirectory = join(staging, runId);
  const draftDirectory = join(drafts, runId);
  const sources = verified.map(({ reference }) => reference);
  const temporary = await mkdtemp(join(staging, ".stage-"));
  let createdDraft = false;

  try {
    const sourceDirectory = join(temporary, "sources");
    await mkdir(sourceDirectory, { mode: 0o700 });
    for (const { reference, bytes } of verified) {
      await writeFile(join(sourceDirectory, reference.stagedFile), bytes, { flag: "wx", mode: 0o400 });
    }
    const mapping = verified.map(({ reference, originalPath }) => ({ ...reference, originalPath }));
    await writeFile(join(temporary, "source-map.json"), JSON.stringify(mapping, null, 2) + "\n", {
      flag: "wx", mode: 0o600,
    });

    await ensureLocalDirectory(drafts, false);
    await mkdir(draftDirectory, { mode: 0o700 });
    createdDraft = true;
    await ensureLocalDirectory(staging, false);
    await rename(temporary, runDirectory);
  } catch (error) {
    if (createdDraft) await rmdir(draftDirectory).catch(() => undefined);
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }

  return {
    runId, inputDirectory: join(runDirectory, "sources"), draftDirectory,
    mappingPath: join(runDirectory, "source-map.json"), sources,
  };
}

/** Stages verified buffers from the existing manifest for a single draft run. */
export async function stageSourceInputs(config: ProjectConfig): Promise<ValidationResult<StagedSourceRun>> {
  let inputs: string;
  try {
    inputs = await resolveWorkspaceDirectory(config, "inputs", false);
  } catch {
    return validationFailure("stage", [{ code: "source_manifest_unreadable" }]);
  }

  const manifest = await readManifest(inputs);
  if (!manifest.ok) return manifest;

  const collected = await collectSourceInputs(config);
  if (!collected.ok) return validationFailure("stage", collected.issues);

  const verified = verifySources(config, manifest.value, collected.value);
  if (!verified) return validationFailure("stage", [{ code: "stage_source_changed" }]);

  try {
    return { ok: true, value: await writeRun(config, inputs, verified) };
  } catch {
    return validationFailure("stage", [{ code: "stage_write_failed" }]);
  }
}
