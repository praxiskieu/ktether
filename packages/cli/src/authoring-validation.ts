import { relative } from "node:path";
import {
  validationFailure,
  type EvidenceLocationIssue,
  type ReviewedQuizDocument,
  type SourceFile,
  type SourceReference,
  type ValidationIssue,
  type ValidationResult,
} from "@quiz/core";
import { createEvidenceLocationResolver } from "./evidence-location.js";
import type { EvidenceLineRange } from "./evidence-location.js";
import { isContained, scopedPath } from "./path-scope.js";
import { loadProjectConfig, type ProjectConfig } from "./project-config.js";
import { collectSourceInputs } from "./source-inputs.js";
import { readSourceManifest } from "./source-manifest.js";

type AuthoringStage = "draft" | "reviewed";

export interface EvidenceOwner {
  record: "question" | "engineeringProcess";
  id: string;
  sourceRefs: readonly SourceReference[];
}

export interface ResolvedAuthoringEvidence {
  owner: Pick<EvidenceOwner, "record" | "id">;
  source: SourceFile;
  reference: SourceReference;
  range: EvidenceLineRange;
  bytes: Buffer;
}

function evidenceOwners(document: ReviewedQuizDocument, stage: AuthoringStage): EvidenceOwner[] {
  const questions = stage === "draft"
    ? document.questions
    : document.questions.filter(({ review }) => review.status === "approved");
  const processes = document.engineeringProcesses.filter(({ id }) =>
    stage === "draft" || (questions.length > 0 && id === document.quiz.engineeringProcessId));
  return [
    ...questions.map(({ id, sourceRefs }) => ({ record: "question" as const, id, sourceRefs })),
    ...processes.map(({ id, sourceRefs }) => ({ record: "engineeringProcess" as const, id, sourceRefs })),
  ];
}

function selectedPath(config: ProjectConfig, source: SourceFile): ProjectConfig["selectedPaths"][number] | undefined {
  const root = config.sourceRoots.find(({ id }) => id === source.rootId);
  if (!root) return;
  const absolutePath = scopedPath(root.path, source.path);
  if (!absolutePath || !source.path || relative(root.path, absolutePath) !== source.path) return;
  if (!config.selectedPaths.some((selection) =>
    selection.rootId === root.id && isContained(selection.absolutePath, absolutePath))) return;
  return { rootId: root.id, path: source.path, absolutePath };
}

function sourceMismatch(id: string): EvidenceLocationIssue {
  return { code: "evidence_source_mismatch", record: "sourceFile", id };
}

/** Validates live evidence for a document that has passed package validation. */
export async function validateAuthoringEvidence(
  document: ReviewedQuizDocument, stage: AuthoringStage, configPath?: string,
): Promise<ValidationResult<undefined>> {
  const result = await resolveAuthoringEvidence(document, stage, evidenceOwners(document, stage), configPath);
  return result.ok ? { ok: true, value: undefined } : result;
}

/** Resolves citations against the same verified byte snapshot used for validation. */
export async function resolveAuthoringEvidence(
  document: ReviewedQuizDocument, stage: AuthoringStage | "review", owners: EvidenceOwner[], configPath?: string,
): Promise<ValidationResult<ResolvedAuthoringEvidence[]>> {
  const citedIds = new Set(owners.flatMap(({ sourceRefs }) => sourceRefs.map(({ sourceFileId }) => sourceFileId)));
  if (citedIds.size === 0) return { ok: true, value: [] };

  const loaded = await loadProjectConfig(configPath);
  if (!loaded.ok) return loaded;
  const config = loaded.value;
  const manifest = await readSourceManifest(config, stage);
  if (!manifest.ok) return manifest;

  const issues: ValidationIssue[] = [];
  const recorded = new Map(manifest.value.sourceFiles.map((file) => [file.id, file]));
  const recordedRoots = new Map(manifest.value.sourceSet.roots.map(({ id, path }) => [id, path]));
  const documentSources = new Map(document.sourceFiles.map((file) => [file.id, file]));
  const documentRoots = new Map(document.sourceSet.roots.map(({ id, path }) => [id, path]));
  const requested: ProjectConfig["selectedPaths"] = [];
  const sources: SourceFile[] = [];
  for (const id of citedIds) {
    const source = documentSources.get(id);
    const file = recorded.get(id);
    if (!source || !file || source.sourceSetId !== file.sourceSetId
      || source.rootId !== file.rootId || source.path !== file.path || source.version !== file.version
      || documentRoots.get(source.rootId) !== recordedRoots.get(file.rootId)
      || recordedRoots.get(file.rootId) === undefined) {
      issues.push(sourceMismatch(id));
      continue;
    }
    const selection = selectedPath(config, file);
    if (!selection) {
      issues.push(sourceMismatch(id));
      continue;
    }
    requested.push(selection);
    sources.push(file);
  }
  if (issues.length > 0) return validationFailure(stage, issues);

  // Use the collector's guarded opens and limits for only the cited, configured files.
  const rootIds = new Set(requested.map(({ rootId }) => rootId));
  const collected = await collectSourceInputs({
    ...config,
    sourceRoots: config.sourceRoots.filter(({ id }) => rootIds.has(id)),
    selectedPaths: requested,
  }, { filesOnly: true, expectedRootPaths: recordedRoots });
  if (!collected.ok) return validationFailure(stage, collected.issues);

  const bytesByPath = new Map(collected.value.files.map(({ rootId, path, bytes }) =>
    [JSON.stringify([rootId, path]), bytes]));
  const resolvers = new Map<string, {
    resolve: ReturnType<typeof createEvidenceLocationResolver>;
    source: SourceFile;
    bytes: Buffer;
  }>();
  for (const source of sources) {
    const bytes = bytesByPath.get(JSON.stringify([source.rootId, source.path]));
    if (!bytes) {
      issues.push(sourceMismatch(source.id));
    } else {
      resolvers.set(source.id, { resolve: createEvidenceLocationResolver(source, bytes), source, bytes });
    }
  }
  if (issues.length > 0) return validationFailure(stage, issues);

  const resolved: ResolvedAuthoringEvidence[] = [];
  for (const { record, id, sourceRefs } of owners) {
    for (const reference of sourceRefs) {
      const { resolve, source, bytes } = resolvers.get(reference.sourceFileId)!;
      const location = resolve(reference);
      if (location.ok) {
        resolved.push({ owner: { record, id }, source, reference, range: location.value, bytes });
      } else {
        issues.push({ ...location.issue, record, id, field: "sourceRefs", relatedId: reference.sourceFileId });
      }
    }
  }
  return issues.length === 0 ? { ok: true, value: resolved } : validationFailure(stage, issues);
}
