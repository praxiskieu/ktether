import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { validationFailure, type ValidationResult } from "@quiz/core";
import type { ProjectConfig } from "./project-config.js";
import { ensureLocalDirectory, resolveWorkspaceDirectory } from "./project-workspace.js";
import { collectSourceInputs, type CollectedSourceInputs } from "./source-inputs.js";
import { fingerprintSourceBytes, readSourceManifest, type SourceManifest } from "./source-manifest.js";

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
  const manifest = await readSourceManifest(config, "stage");
  if (!manifest.ok) return manifest;

  const collected = await collectSourceInputs(config);
  if (!collected.ok) return validationFailure("stage", collected.issues);

  const verified = verifySources(config, manifest.value, collected.value);
  if (!verified) return validationFailure("stage", [{ code: "stage_source_changed" }]);

  try {
    const inputs = await resolveWorkspaceDirectory(config, "inputs", false);
    return { ok: true, value: await writeRun(config, inputs, verified) };
  } catch {
    return validationFailure("stage", [{ code: "stage_write_failed" }]);
  }
}
