import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { buildContent, retryTopic } from "./content.mjs";

const run = promisify(execFile);

const selection = [
  { id: "retry-policy", rootId: "policy-repo", directory: "git", path: "retry-policy.json" },
  { id: "retry-runbook", rootId: "runbook-folder", directory: "markdown", path: "retry-runbook.md" },
];

async function writeJson(directory, path, value) {
  await writeFile(join(directory, path), JSON.stringify(value, null, 2) + "\n");
}

export async function createRetryRunbookFixtures({ includeContractFixtures = true } = {}) {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-retry-runbook-"));

  try {
    const roots = [];
    const sourceFiles = [];
    const selectedPaths = [];

    for (const spec of selection) {
      const rootPath = join(directory, "sources", spec.directory);
      const sourcePath = join(rootPath, spec.path);
      await mkdir(rootPath, { recursive: true });
      await writeFile(sourcePath, await readFile(new URL(
        `./sources/${spec.directory}/${spec.path}`, import.meta.url,
      )));

      const git = spec.directory === "git";
      if (git) {
        const options = {
          cwd: rootPath,
          env: {
            PATH: process.env.PATH,
            GIT_CONFIG_NOSYSTEM: "1",
            GIT_CONFIG_GLOBAL: join(directory, "unused-git-config"),
          },
        };
        await run("git", ["init", "--template=", "--initial-branch=main", "--quiet"], options);
        await run("git", ["add", "--", spec.path], options);
      }

      roots.push({ id: spec.rootId, path: rootPath });
      selectedPaths.push(sourcePath);
      const version = createHash("sha256").update(await readFile(sourcePath)).digest("hex");
      sourceFiles.push({
        id: spec.id,
        sourceSetId: "retry-runbook-sources",
        rootId: spec.rootId,
        path: spec.path,
        kind: git ? "git" : "markdown",
        version: `sha256:${version}`,
        ...(git ? { gitCommit: null } : {}),
      });
    }

    const collectionConfig = {
      additionalExtensions: [],
      maxFileBytes: 1048576,
      maxFiles: 200,
      maxTotalBytes: 20971520,
    };
    const sourceSet = { id: "retry-runbook-sources", selectedPaths, roots, collectionConfig };
    const manifest = { sourceSet, sourceFiles };
    const { draft, reviewed, published, handoffDraft } = buildContent(manifest);
    const paths = { inputs: "inputs", drafts: "drafts", published: "published" };
    const config = {
      projectId: "synthetic-retry-runbook",
      sourceRoots: roots,
      selectedPaths: selection.map(({ rootId, path }) => ({ rootId, path })),
      topic: retryTopic,
      requestedQuestionCount: draft.generationRun.requestedQuestionCount,
      paths,
    };

    for (const folder of Object.values(paths)) {
      await mkdir(join(directory, folder));
    }

    const files = {
      "quiz.config.json": config,
      "inputs/source-manifest.json": manifest,
      "drafts/retry.draft.json": draft,
      "drafts/retry.reviewed.json": reviewed,
      "drafts/handoff.draft.json": handoffDraft,
    };

    if (includeContractFixtures) {
      await mkdir(join(directory, "invalid"));
      const [single, multiple] = published.questions;
      Object.assign(files, {
        "published/retry.json": published,
        "invalid/unsupported-version.json": { ...published, schemaVersion: "2" },
        "invalid/draft-in-published.json": { ...published, questions: [draft.questions[0], multiple] },
        "invalid/dangling-choice.json": {
          ...published,
          questions: [{ ...single, correctChoiceIds: ["missing-choice"] }, multiple],
        },
        "invalid/unknown-source.json": {
          ...published,
          questions: [{
            ...single,
            sourceRefs: [{ ...single.sourceRefs[0], sourceFileId: "missing-source" }],
          }, multiple],
        },
      });
    }

    for (const [path, value] of Object.entries(files)) {
      await writeJson(directory, path, value);
    }
    return directory;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

if (import.meta.main) {
  console.log(await createRetryRunbookFixtures());
}
