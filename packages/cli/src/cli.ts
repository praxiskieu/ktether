import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { formatValidationErrors, parseValidationJson, validationFailure, type ValidationFailure } from "@quiz/core";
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

type ExitCode = 0 | 1 | 2;
type OptionValues = Record<string, string | string[] | boolean | undefined>;

interface Command {
  usage: string;
  summary: string;
  options: ParseArgsOptionsConfig;
  run: (values: OptionValues) => Promise<ExitCode>;
}

const validationUsage = "Usage: npm run validate -- --stage <draft|reviewed> --input <file> [--config <file>]";
const collectUsage = "Usage: npm run collect -- [--config <file>]";
const stageUsage = "Usage: npm run stage -- [--config <file>]";
const reviewUsage = [
  "Usage: npm run review -- --input <file> --question <id> --decision <approved|rejected> [--reviewer <name>] [--config <file>] [--apply]",
  "       npm run review -- --input <file> --all-drafts --decision <approved|rejected> [--exclude <id> ...] [--reviewer <name>] [--config <file>] [--apply --from-preview <file>]",
].join("\n");
const exportUsage = "Usage: npm run export -- --input <file> [--out <directory>] [--config <file>]";
const checkSourcesUsage = "Usage: npm run check-sources -- --input <published-file> [--config <file>]";
const backupUsage = "Usage: npm run backup -- --destination <directory> [--config <file>] [--retain <count>]";
const restoreUsage = "Usage: npm run restore -- --snapshot <directory> --destination <directory>";
const commands = new Map<string, Command>([
  ["collect", {
    usage: collectUsage,
    summary: "Collect selected sources and write a fingerprinted manifest.",
    options: { config: { type: "string" } },
    run: collect,
  }],
  ["stage", {
    usage: stageUsage,
    summary: "Stage selected sources that match the recorded manifest.",
    options: { config: { type: "string" } },
    run: stage,
  }],
  ["validate", {
    usage: validationUsage,
    summary: "Validate a draft or reviewed quiz against its recorded and current evidence.",
    options: { stage: { type: "string" }, input: { type: "string" }, config: { type: "string" } },
    run: validate,
  }],
  ["review", {
    usage: reviewUsage,
    summary: "Preview and confirm a review decision for one question or a batch of drafts.",
    options: {
      input: { type: "string" }, question: { type: "string" }, decision: { type: "string" },
      reviewer: { type: "string" }, config: { type: "string" }, apply: { type: "boolean" },
      "all-drafts": { type: "boolean" }, exclude: { type: "string", multiple: true },
      "from-preview": { type: "string" },
    },
    run: review,
  }],
  ["export", {
    usage: exportUsage,
    summary: "Validate and atomically publish an approved quiz package.",
    options: { input: { type: "string" }, out: { type: "string" }, config: { type: "string" } },
    run: exportQuiz,
  }],
  ["check-sources", {
    usage: checkSourcesUsage,
    summary: "Report questions affected by changed or unavailable published evidence.",
    options: { input: { type: "string" }, config: { type: "string" } },
    run: checkSources,
  }],
  ["backup", {
    usage: backupUsage,
    summary: "Create a hashed snapshot in the approved backup directory.",
    options: { config: { type: "string" }, destination: { type: "string" }, retain: { type: "string" } },
    run: backup,
  }],
  ["restore", {
    usage: restoreUsage,
    summary: "Verify and restore a snapshot into a new or empty workspace.",
    options: { snapshot: { type: "string" }, destination: { type: "string" } },
    run: restore,
  }],
]);

function generalHelp(): string {
  const lines = [...commands].map(([name, command]) => `  ${name}  ${command.summary}`);
  return ["Usage: npm run quiz -- <command> [options]", "", "Commands", ...lines,
    "", "Use --help after a command for its options."].join("\n");
}

function reportFailure(failure: ValidationFailure): void {
  process.stderr.write(`${formatValidationErrors(failure)}\n`);
}

function argumentFailure(usage: string): 2 {
  reportFailure(validationFailure("cli", [{ code: "invalid_arguments" }]));
  process.stderr.write(`${usage}\n`);
  return 2;
}

async function collect({ config }: OptionValues): Promise<ExitCode> {
  if (config !== undefined && (typeof config !== "string" || !config.trim())) {
    return argumentFailure(collectUsage);
  }
  const loaded = await loadProjectConfig(config);
  if (!loaded.ok) {
    reportFailure(loaded);
    return 1;
  }

  const result = await collectSourceManifest(loaded.value);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }

  const { manifest, totalBytes, skippedEntries } = result.value;
  process.stdout.write(`[collect] Wrote source-manifest.json with ${manifest.sourceFiles.length} files, ${totalBytes} bytes, and ${skippedEntries} skipped entries.\n`);
  return 0;
}

async function stage({ config }: OptionValues): Promise<ExitCode> {
  if (config !== undefined && (typeof config !== "string" || !config.trim())) {
    return argumentFailure(stageUsage);
  }
  const loaded = await loadProjectConfig(config);
  if (!loaded.ok) {
    reportFailure(loaded);
    return 1;
  }

  const result = await stageSourceInputs(loaded.value);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }

  const { runId, sources } = result.value;
  process.stdout.write(`[stage] Staged ${sources.length} files for run ${runId}.\n`);
  return 0;
}

async function validate({ stage, input, config }: OptionValues): Promise<ExitCode> {
  if ((stage !== "draft" && stage !== "reviewed") || typeof input !== "string" || !input.trim()
    || (config !== undefined && (typeof config !== "string" || !config.trim()))) {
    return argumentFailure(validationUsage);
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    reportFailure(validationFailure(stage, [{ code: "input_unreadable" }]));
    return 1;
  }

  const result = validatePackageJson(text, stage);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }

  if (stage === "draft") {
    const unresolved = result.value.questions.filter(({ evidenceGap }) => evidenceGap !== undefined);
    if (unresolved.length > 0) {
      const issues = unresolved.map(({ id }) => ({
        code: "evidence_unresolved", record: "question", id, field: "evidenceGap",
      } as const));
      reportFailure(validationFailure("draft", issues));
    }
  }
  const evidence = await validateAuthoringEvidence(result.value, stage, config);
  if (!evidence.ok) {
    reportFailure(evidence);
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

async function review({
  input, question, decision, reviewer, config, apply, "all-drafts": allDrafts, exclude, "from-preview": fromPreview,
}: OptionValues): Promise<ExitCode> {
  if (typeof input !== "string" || !input.trim()
    || (decision !== "approved" && decision !== "rejected")
    || (reviewer !== undefined && (typeof reviewer !== "string" || !reviewer.trim()))
    || (config !== undefined && (typeof config !== "string" || !config.trim()))
    || (apply === true && decision === "approved" && reviewer === undefined)) {
    return argumentFailure(reviewUsage);
  }
  if (allDrafts === true) {
    if (question !== undefined
      || (exclude !== undefined && (!Array.isArray(exclude) || exclude.some((id) => !id.trim())
        || new Set(exclude).size !== exclude.length))) {
      return argumentFailure(reviewUsage);
    }
    if (apply === true) {
      if (typeof fromPreview !== "string" || !fromPreview.trim()) return argumentFailure(reviewUsage);
      return reviewBatch(input, decision, config, reviewer?.trim(), exclude ?? [], fromPreview);
    }
    if (fromPreview !== undefined) return argumentFailure(reviewUsage);
    return reviewBatch(input, decision, config, reviewer?.trim(), exclude ?? [], undefined);
  }
  if (typeof question !== "string" || !question.trim() || exclude !== undefined || fromPreview !== undefined) {
    return argumentFailure(reviewUsage);
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    reportFailure(validationFailure("review", [{ code: "review_terminal_required" }]));
    return 1;
  }

  const snapshot = apply === true ? await readReviewSnapshot(input, config) : undefined;
  let document;
  if (snapshot) {
    if (!snapshot.ok) {
      reportFailure(snapshot);
      return 1;
    }
    document = snapshot.value.document;
  } else {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
    } catch {
      reportFailure(validationFailure("review", [{ code: "input_unreadable" }]));
      return 1;
    }
    const parsed = validatePackageJson(text, "reviewed");
    if (!parsed.ok) {
      reportFailure(parsed);
      return 1;
    }
    document = parsed.value;
  }

  const candidate = await prepareReviewCandidate(document, question, decision, config,
    apply === true ? reviewer?.trim() : reviewer);
  if (!candidate.ok) {
    reportFailure(candidate);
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
      reportFailure(saved);
      return 1;
    }
    process.stdout.write("[review] Decision saved.\n");
  }
  return 0;
}

async function reviewBatch(
  input: string, decision: ReviewDecision, config: string | undefined, reviewer: string | undefined,
  exclusions: readonly string[], fromPreview: string | undefined,
): Promise<ExitCode> {
  function fail(failure: ValidationFailure): 1 {
    reportFailure(failure);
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
    process.stderr.write("[review] No draft questions selected.\n");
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

async function exportQuiz({ input, out, config }: OptionValues): Promise<ExitCode> {
  if (typeof input !== "string" || !input.trim()
    || (out !== undefined && (typeof out !== "string" || !out.trim()))
    || (config !== undefined && (typeof config !== "string" || !config.trim()))) {
    return argumentFailure(exportUsage);
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    reportFailure(validationFailure("export", [{ code: "input_unreadable" }]));
    return 1;
  }
  const inputDocument = parseValidationJson(text, "reviewed");
  if (!inputDocument.ok) {
    reportFailure(inputDocument);
    return 1;
  }

  const result = await publishApprovedPackage(inputDocument.value, { configPath: config, out });
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }
  process.stdout.write(`[export] Published ${result.value.package.questions.length} approved question(s).\n`);
  process.stdout.write("[export] Back up the workspace now with npm run backup.\n");
  return 0;
}

async function checkSources({ input, config }: OptionValues): Promise<ExitCode> {
  if (typeof input !== "string" || !input.trim()
    || (config !== undefined && (typeof config !== "string" || !config.trim()))) {
    return argumentFailure(checkSourcesUsage);
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(input));
  } catch {
    reportFailure(validationFailure("check-sources", [{ code: "input_unreadable" }]));
    return 1;
  }
  const document = parseValidationJson(text, "published");
  if (!document.ok) {
    reportFailure(document);
    return 1;
  }

  const result = await checkPublishedSources(document.value, config);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }
  process.stdout.write("[check-sources] All cited source bytes match their recorded versions.\n");
  return 0;
}

async function backup({ config, destination, retain }: OptionValues): Promise<ExitCode> {
  const count = typeof retain === "string" && /^[1-9][0-9]*$/.test(retain) ? Number(retain) : undefined;
  if (typeof destination !== "string" || !destination.trim()
    || (config !== undefined && (typeof config !== "string" || !config.trim()))
    || (retain !== undefined && !Number.isSafeInteger(count))) {
    return argumentFailure(backupUsage);
  }
  const result = await createBackupSnapshot(destination, config, count);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }
  process.stdout.write(`[backup] Created snapshot ${result.value.snapshotId} with ${result.value.fileCount} files.\n`);
  if (result.value.prunedCount === null) {
    process.stderr.write("[backup] Snapshot saved. Retention did not finish. Check the backup destination and retry.\n");
  } else if (result.value.prunedCount > 0) {
    process.stdout.write(`[backup] Pruned ${result.value.prunedCount} expired snapshot(s).\n`);
  }
  return 0;
}

async function restore({ snapshot, destination }: OptionValues): Promise<ExitCode> {
  if (typeof snapshot !== "string" || !snapshot.trim() || typeof destination !== "string" || !destination.trim()) {
    return argumentFailure(restoreUsage);
  }
  const result = await restoreBackupSnapshot(snapshot, destination);
  if (!result.ok) {
    reportFailure(result);
    return 1;
  }
  process.stdout.write(`[restore] Restored ${result.value.fileCount} verified files.\n`);
  return 0;
}

export async function runCli(args: readonly string[]): Promise<ExitCode> {
  const [name, ...rest] = args;
  if (name === undefined || (rest.length === 0 && ["--help", "-h", "help"].includes(name))) {
    process.stdout.write(`${generalHelp()}\n`);
    return 0;
  }

  const command = commands.get(name);
  if (!command) return argumentFailure(generalHelp());

  let values: OptionValues;
  try {
    const parsed = parseArgs({
      args: rest,
      options: { ...command.options, help: { type: "boolean", short: "h" } },
      strict: true,
      allowPositionals: false,
      tokens: true,
    });
    const seen = new Set<string>();
    for (const token of parsed.tokens) {
      if (token.kind !== "option") continue;
      if (seen.has(token.name) && !command.options[token.name]?.multiple) return argumentFailure(command.usage);
      seen.add(token.name);
    }
    values = parsed.values;
  } catch {
    return argumentFailure(command.usage);
  }

  if (values.help) {
    process.stdout.write(`${command.usage}\n\n${command.summary}\n`);
    return 0;
  }

  return command.run(values);
}

if (import.meta.main) {
  process.exitCode = await runCli(process.argv.slice(2));
}
