import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { collectSourceManifest, loadProjectConfig, stageSourceInputs, validateAuthoringEvidence } from "@quiz/cli";
import { formatValidationErrors } from "@quiz/core";
import { validateDraftPackage } from "@quiz/core/package-validation";
import { pilotTopics } from "./topics.mjs";

const contentWorkflow = {
  id: "pilot-rehearsal",
  version: "1",
  steps: ["collect", "draft", "review", "validate", "publish-locally"],
};

function checked(result) {
  if (!result.ok) throw new Error(formatValidationErrors(result));
  return result.value;
}

async function writeJson(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}

async function createTeamDraft(workspace, { topic, questions }) {
  const paths = [...new Set(questions.map(({ source }) => source))];
  const rootId = "project-docs";
  const rootPath = join(workspace, "sources");
  for (const path of paths) {
    const destination = join(rootPath, path);
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    await copyFile(new URL(`../../${path}`, import.meta.url), destination, constants.COPYFILE_EXCL);
  }

  const configPath = join(workspace, "quiz.config.json");
  await writeJson(configPath, {
    projectId: `pilot-demo-${topic.id}`,
    sourceRoots: [{ id: rootId, path: rootPath }],
    selectedPaths: paths.map((path) => ({ rootId, path })),
    topic,
    requestedQuestionCount: questions.length,
    paths: { inputs: "inputs", drafts: "drafts", published: "published" },
  });
  const config = checked(await loadProjectConfig(configPath));
  const { manifest } = checked(await collectSourceManifest(config));
  const stage = checked(await stageSourceInputs(config));
  const sourceByPath = new Map(manifest.sourceFiles.map((source) => [source.path, source]));
  const quizId = `pilot-demo-${topic.id}`;
  const draft = {
    schemaVersion: "1",
    ...manifest,
    topic,
    engineeringProcesses: [],
    contentWorkflow,
    generationRun: {
      id: stage.runId,
      topicId: topic.id,
      sourceSetId: manifest.sourceSet.id,
      contentWorkflowId: contentWorkflow.id,
      requestedQuestionCount: questions.length,
      instructionsVersion: "1",
      generatedAt: new Date().toISOString(),
    },
    quiz: {
      id: quizId,
      topicId: topic.id,
      title: topic.title,
      contentVersion: "1",
      questionIds: questions.map(({ id }) => id),
    },
    questions: questions.map(({ id, prompt, choices: answers, correct, explanation, source, heading }) => {
      const reference = sourceByPath.get(source);
      if (!reference) throw new Error("A demo question is missing its selected source.");
      const choices = answers.map((text, index) => ({ id: `choice-${index + 1}`, text }));
      return {
        id,
        quizId,
        type: correct.length === 1 ? "single_answer" : "multiple_answer",
        prompt,
        choices,
        correctChoiceIds: correct.map((index) => choices[index].id),
        explanation,
        sourceRefs: [{ sourceFileId: reference.id, sourceVersion: reference.version, heading }],
        review: { status: "draft" },
      };
    }),
  };
  const valid = checked(validateDraftPackage(draft));
  checked(await validateAuthoringEvidence(valid, "draft", configPath));
  await writeJson(join(stage.draftDirectory, "quiz.draft.json"), valid);
}

if (import.meta.main) {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-pilot-drafts-"));
  try {
    for (const fixture of pilotTopics) {
      await createTeamDraft(join(directory, fixture.topic.id), fixture);
    }
    console.log(directory);
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    console.error(error.message);
    process.exitCode = 1;
  }
}
