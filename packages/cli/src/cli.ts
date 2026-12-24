import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { parseValidationJson, validationFailure, type ValidationFailure, type ValidationStage } from "@quiz/core";
import { validatePackageJson } from "@quiz/core/package-validation";
import { validateAuthoringEvidence } from "./authoring-validation.js";
import { createBackupSnapshot } from "./backup.js";
import { loadProjectConfig } from "./project-config.js";
import { publishApprovedPackage } from "./publish-package.js";
import { restoreBackupSnapshot } from "./restore.js";
import { formatReviewBatch, formatReviewCandidate, prepareReviewCandidate, prepareReviewCandidates,
  type ReviewDecision } from "./review-candidate.js";
import { persistReviewDecision, persistReviewDecisions, readReviewSnapshot } from "./review-decision.js";
import { checkPublishedSources } from "./source-changes.js";
import { collectSourceManifest } from "./source-manifest.js";
import { stageSourceInputs } from "./source-staging.js";

type ExitCode = 0 | 1;

interface ConfigOptions {
  config?: string;
}

interface InputOptions extends ConfigOptions {
  input: string;
}

interface ReviewOptions extends InputOptions {
  question?: string;
  all_drafts: boolean;
  decision: ReviewDecision;
  reviewer?: string;
  apply: boolean;
  exclude?: string[];
  from_preview?: string;
}

export interface CommandOptions {
  collect: ConfigOptions;
  stage: ConfigOptions;
  validate: InputOptions & { stage: "draft" | "reviewed" };
  review: ReviewOptions;
  export: InputOptions & { out?: string };
  "check-sources": InputOptions;
  backup: ConfigOptions & { destination: string; retain?: number };
  restore: { snapshot: string; destination: string };
}

export interface CommandLog {
  failure(failure: ValidationFailure, level?: "error" | "warning"): void;
  warning(stage: ValidationStage, code: string, message: string): void;
}

async function collect({ config }: ConfigOptions, log: CommandLog): Promise<ExitCode> {
  const loaded = await loadProjectConfig(config);
  if (!loaded.ok) {
    log.failure(loaded);
    return 1;
  }

  const result = await collectSourceManifest(loaded.value);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }

  const { manifest, totalBytes, skippedEntries } = result.value;
  process.stdout.write(`[collect] Wrote source-manifest.json with ${manifest.sourceFiles.length} files, ${totalBytes} bytes, and ${skippedEntries} skipped entries.\n`);
  return 0;
}

async function stage({ config }: ConfigOptions, log: CommandLog): Promise<ExitCode> {
  const loaded = await loadProjectConfig(config);
  if (!loaded.ok) {
    log.failure(loaded);
    return 1;
  }

  const result = await stageSourceInputs(loaded.value);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }

  const { runId, sources } = result.value;
  process.stdout.write(`[stage] Staged ${sources.length} files for run ${runId}.\n`);
  return 0;
}

async function validate({ stage, input, config }: CommandOptions["validate"], log: CommandLog): Promise<ExitCode> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    log.failure(validationFailure(stage, [{ code: "input_unreadable" }]));
    return 1;
  }

  const result = validatePackageJson(text, stage);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }

  if (stage === "draft") {
    const unresolved = result.value.questions.filter(({ evidenceGap }) => evidenceGap !== undefined);
    if (unresolved.length > 0) {
      const issues = unresolved.map(({ id }) => ({
        code: "evidence_unresolved", record: "question", id, field: "evidenceGap",
      } as const));
      log.failure(validationFailure("draft", issues), "warning");
    }
  }
  const evidence = await validateAuthoringEvidence(result.value, stage, config);
  if (!evidence.ok) {
    log.failure(evidence);
    return 1;
  }

  process.stdout.write(`[${stage}] Validation passed.\n`);
  return 0;
}

function confirmReview(token: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    terminal.once("close", () => resolve(false));
    terminal.once("SIGINT", () => terminal.close());
    terminal.once("line", (answer) => {
      resolve(answer.trim() === token);
      terminal.close();
    });
    terminal.setPrompt(`Type ${token} to record the decision, or press Enter to cancel: `);
    terminal.prompt();
  });
}

async function review(options: ReviewOptions, log: CommandLog): Promise<ExitCode> {
  const { input, question, decision, reviewer, config, apply, all_drafts: allDrafts,
    exclude = [], from_preview: fromPreview } = options;
  if (allDrafts) {
    return reviewBatch(input, decision, config, reviewer?.trim(), exclude, fromPreview, log);
  }
  if (question === undefined) throw new Error("Missing review question");
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    log.failure(validationFailure("review", [{ code: "review_terminal_required" }]));
    return 1;
  }

  const snapshot = apply === true ? await readReviewSnapshot(input, config) : undefined;
  let document;
  if (snapshot) {
    if (!snapshot.ok) {
      log.failure(snapshot);
      return 1;
    }
    document = snapshot.value.document;
  } else {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
    } catch {
      log.failure(validationFailure("review", [{ code: "input_unreadable" }]));
      return 1;
    }
    const parsed = validatePackageJson(text, "reviewed");
    if (!parsed.ok) {
      log.failure(parsed);
      return 1;
    }
    document = parsed.value;
  }

  const candidate = await prepareReviewCandidate(document, question, decision, config,
    apply === true ? reviewer?.trim() : reviewer);
  if (!candidate.ok) {
    log.failure(candidate);
    return 1;
  }
  process.stdout.write(`${formatReviewCandidate(candidate.value)}\n`);
  if (snapshot?.ok) {
    if (!await confirmReview(decision === "approved" ? "approve" : "reject")) {
      process.stdout.write("[review] Decision cancelled.\n");
      return 0;
    }
    const saved = await persistReviewDecision(snapshot.value, candidate.value, config);
    if (!saved.ok) {
      log.failure(saved);
      return 1;
    }
    process.stdout.write("[review] Decision saved.\n");
  }
  return 0;
}

async function reviewBatch(
  input: string, decision: ReviewDecision, config: string | undefined, reviewer: string | undefined,
  exclusions: readonly string[], fromPreview: string | undefined, log: CommandLog,
): Promise<ExitCode> {
  function fail(failure: ValidationFailure): 1 {
    log.failure(failure);
    return 1;
  }
  if (fromPreview !== undefined && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    return fail(validationFailure("review", [{ code: "review_terminal_required" }]));
  }

  const snapshot = await readReviewSnapshot(input, config);
  if (!snapshot.ok) return fail(snapshot);
  const { bytes, document } = snapshot.value;
  const knownIds = new Set(document.quiz.questionIds);
  for (const id of exclusions) {
    if (!knownIds.has(id)) {
      return fail(validationFailure("review", [{ code: "review_question_missing", record: "question", id }]));
    }
  }
  const excluded = new Set(exclusions);
  const drafts = new Set(document.questions.filter(({ review }) => review.status === "draft").map(({ id }) => id));
  const ids = document.quiz.questionIds.filter((id) => drafts.has(id) && !excluded.has(id));
  if (ids.length === 0) {
    if (fromPreview !== undefined) return fail(validationFailure("review", [{ code: "review_preview_mismatch" }]));
    log.warning("review", "no_drafts_selected", "No draft questions selected.");
    return 0;
  }

  const candidates = await prepareReviewCandidates(document, ids, decision, config, reviewer);
  if (!candidates.ok) return fail(candidates);
  const inputRevision = createHash("sha256").update(bytes).digest("hex");
  const preview = `${formatReviewBatch(document.quiz.id, inputRevision, candidates.value)}\n`;
  if (fromPreview === undefined) {
    process.stdout.write(preview);
    return 0;
  }

  const savedPreview = await readFile(fromPreview).catch(() => undefined);
  if (!savedPreview?.equals(Buffer.from(preview))) {
    return fail(validationFailure("review", [{ code: "review_preview_mismatch" }]));
  }
  const count = ids.length;
  process.stdout.write(`[review] Verified the saved preview for ${count} draft question(s). Confirm only after independently reviewing every selected question and its evidence.\n`);
  const token = `${decision === "approved" ? "approve" : "reject"} ${count}`;
  if (!await confirmReview(token)) {
    process.stdout.write("[review] Decision cancelled.\n");
    return 0;
  }
  const saved = await persistReviewDecisions(snapshot.value, candidates.value, config);
  if (!saved.ok) return fail(saved);
  process.stdout.write(`[review] Recorded ${count} ${decision} decision(s).\n`);
  return 0;
}

async function exportQuiz({ input, out, config }: CommandOptions["export"], log: CommandLog): Promise<ExitCode> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    log.failure(validationFailure("export", [{ code: "input_unreadable" }]));
    return 1;
  }
  const inputDocument = parseValidationJson(text, "reviewed");
  if (!inputDocument.ok) {
    log.failure(inputDocument);
    return 1;
  }

  const result = await publishApprovedPackage(inputDocument.value, { configPath: config, out });
  if (!result.ok) {
    log.failure(result);
    return 1;
  }
  process.stdout.write(`[export] Published ${result.value.package.questions.length} approved question(s).\n`);
  process.stdout.write("[export] Back up the workspace now with ktether backup.\n");
  return 0;
}

async function checkSources({ input, config }: InputOptions, log: CommandLog): Promise<ExitCode> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    log.failure(validationFailure("check-sources", [{ code: "input_unreadable" }]));
    return 1;
  }
  const document = parseValidationJson(text, "published");
  if (!document.ok) {
    log.failure(document);
    return 1;
  }

  const result = await checkPublishedSources(document.value, config);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }
  process.stdout.write("[check-sources] All cited source bytes match their recorded versions.\n");
  return 0;
}

async function backup({ config, destination, retain }: CommandOptions["backup"], log: CommandLog): Promise<ExitCode> {
  const result = await createBackupSnapshot(destination, config, retain);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }
  process.stdout.write(`[backup] Created snapshot ${result.value.snapshotId} with ${result.value.fileCount} files.\n`);
  if (result.value.prunedCount === null) {
    log.warning("backup", "retention_incomplete", "Snapshot saved. Retention did not finish. Check the backup destination and retry.");
  } else if (result.value.prunedCount > 0) {
    process.stdout.write(`[backup] Pruned ${result.value.prunedCount} expired snapshot(s).\n`);
  }
  return 0;
}

async function restore({ snapshot, destination }: CommandOptions["restore"], log: CommandLog): Promise<ExitCode> {
  const result = await restoreBackupSnapshot(snapshot, destination);
  if (!result.ok) {
    log.failure(result);
    return 1;
  }
  process.stdout.write(`[restore] Restored ${result.value.fileCount} verified files.\n`);
  return 0;
}

export const commands: { [Name in keyof CommandOptions]: (options: CommandOptions[Name], log: CommandLog) => Promise<ExitCode> } = {
  collect,
  stage,
  validate,
  review,
  export: exportQuiz,
  "check-sources": checkSources,
  backup,
  restore,
};

export function runCommand<Name extends keyof CommandOptions>(
  name: Name, options: CommandOptions[Name], log: CommandLog,
): Promise<ExitCode> {
  return commands[name](options, log);
}
