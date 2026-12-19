import { constants } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { collectSourceManifest, loadProjectConfig } from "@quiz/cli";
import { additionalTopics } from "./topics.mjs";

const generatedAt = "2026-01-01T00:00:00Z";
const contentWorkflow = {
  id: "synthetic-topic-workflow",
  version: "1",
  steps: ["collect", "draft", "review", "validate", "publish-locally"],
};

export async function createAdditionalTopicFixtures(directory) {
  const fixtures = [];
  for (const { topic, questions } of additionalTopics) {
    const rootPath = join(directory, "sources", topic.id);
    const sourceName = `${topic.id}.md`;
    await mkdir(rootPath);
    await copyFile(
      new URL(`./sources/${sourceName}`, import.meta.url),
      join(rootPath, sourceName),
      constants.COPYFILE_EXCL,
    );

    const configPath = join(directory, `${topic.id}.config.json`);
    const config = {
      projectId: `synthetic-${topic.id}`,
      sourceRoots: [{ id: `${topic.id}-runbook`, path: rootPath }],
      selectedPaths: [{ rootId: `${topic.id}-runbook`, path: sourceName }],
      topic,
      requestedQuestionCount: questions.length,
      paths: { inputs: `inputs/${topic.id}`, drafts: "drafts", published: "published" },
    };
    await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
    const loaded = await loadProjectConfig(configPath);
    if (!loaded.ok) return loaded;
    const collected = await collectSourceManifest(loaded.value);
    if (!collected.ok) return collected;

    const { sourceSet, sourceFiles } = collected.value.manifest;
    const [source] = sourceFiles;
    if (!source || sourceFiles.length !== 1) throw new Error("Expected one synthetic topic source.");

    const reviewed = {
      schemaVersion: "1",
      sourceSet,
      sourceFiles,
      topic,
      engineeringProcesses: [],
      contentWorkflow,
      generationRun: {
        id: `synthetic-${topic.id}-run`,
        topicId: topic.id,
        sourceSetId: sourceSet.id,
        contentWorkflowId: contentWorkflow.id,
        requestedQuestionCount: questions.length,
        instructionsVersion: "1",
        generatedAt,
      },
      quiz: {
        id: topic.id,
        title: topic.title,
        topicId: topic.id,
        contentVersion: "1",
        questionIds: questions.map(({ id }) => id),
      },
      questions: questions.map(({ heading, ...question }) => ({
        ...question,
        quizId: topic.id,
        sourceRefs: [{ sourceFileId: source.id, sourceVersion: source.version, heading }],
        review: {
          status: "approved",
          reviewerName: "Synthetic schema fixture",
          reviewedAt: "2026-01-01T00:01:00Z",
        },
      })),
    };
    const reviewedPath = join(directory, "drafts", `${topic.id}.reviewed.json`);
    fixtures.push({ configPath, reviewedPath, reviewed });
  }
  return { ok: true, value: fixtures };
}
