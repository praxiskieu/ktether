import { validationFailure, type PublishedQuizPackage, type SourceChangeIssue, type ValidationResult } from "@quiz/core";
import { validatePublishedPackage } from "@quiz/core/package-validation";
import { loadProjectConfig } from "./project-config.js";
import { collectSourceInputs, findConfiguredSourceSelection } from "./source-inputs.js";
import { fingerprintSourceBytes } from "./source-manifest.js";

function citedSourceQuestions(document: PublishedQuizPackage): Map<string, string[]> {
  const questions = new Map(document.questions.map((question) => [question.id, question]));
  const linkedProcess = document.engineeringProcesses.find(({ id }) => id === document.quiz.engineeringProcessId);
  const processSources = linkedProcess?.sourceRefs.map(({ sourceFileId }) => sourceFileId) ?? [];
  const dependencies = new Map<string, string[]>();
  for (const questionId of document.quiz.questionIds) {
    const direct = questions.get(questionId)!.sourceRefs.map(({ sourceFileId }) => sourceFileId);
    for (const sourceId of new Set([...direct, ...processSources])) {
      const affected = dependencies.get(sourceId);
      if (affected) affected.push(questionId);
      else dependencies.set(sourceId, [questionId]);
    }
  }
  return dependencies;
}

/** Checks the versions recorded in a published package against the current selected files. */
export async function checkPublishedSources(input: unknown, configPath?: string): Promise<ValidationResult<undefined>> {
  const published = validatePublishedPackage(input);
  if (!published.ok) return published;
  const loaded = await loadProjectConfig(configPath);
  if (!loaded.ok) return loaded;

  const config = loaded.value;
  const document = published.value;
  const dependencies = citedSourceQuestions(document);
  const expectedRootPaths = new Map(document.sourceSet.roots.map(({ id, path }) => [id, path]));
  const issues: SourceChangeIssue[] = [];

  for (const source of document.sourceFiles) {
    const affectedQuestionIds = dependencies.get(source.id);
    if (!affectedQuestionIds) continue;
    const report = (code: SourceChangeIssue["code"]) => {
      issues.push({ code, record: "sourceFile", id: source.id, affectedQuestionIds });
    };

    const selection = findConfiguredSourceSelection(config, source);
    if (!selection) {
      report("source_unreadable");
      continue;
    }

    // Inspect one file at a time so a missing or inaccessible source cannot hide other changes.
    const current = await collectSourceInputs({
      ...config,
      sourceRoots: config.sourceRoots.filter(({ id }) => id === source.rootId),
      selectedPaths: [selection],
    }, { filesOnly: true, expectedRootPaths, checkFingerprint: true });
    if (!current.ok) {
      report(current.issues.some(({ code }) => code === "source_missing") ? "source_missing" : "source_unreadable");
      continue;
    }

    const file = current.value.files[0];
    if (!file) report("source_unreadable");
    else if (fingerprintSourceBytes(file.bytes) !== source.version) report("source_content_changed");
  }
  return issues.length === 0 ? { ok: true, value: undefined } : validationFailure("check-sources", issues);
}
