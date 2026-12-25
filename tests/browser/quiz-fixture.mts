import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test as base } from "@playwright/test";
import type { PublishedQuizPackage } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import { createRetryRunbookFixtures } from "../../examples/retry-runbook/create-fixtures.mjs";

interface LearnerFixture {
  quiz: PublishedQuizPackage;
  url: string;
  file: string;
  publish: (quiz: PublishedQuizPackage) => Promise<void>;
}

const entry = fileURLToPath(new URL("../../apps/server/dist/index.js", import.meta.url));
const host = "127.0.0.1";

export function topic(quiz: PublishedQuizPackage, id: string, title: string, count: number) {
  const copy = structuredClone(quiz);
  copy.quiz.id = id;
  copy.quiz.title = title;
  copy.sourceFiles[0].path = `runbooks/${id}.md`;
  function questionAt(index: number) {
    const question = structuredClone(quiz.questions[index % quiz.questions.length]);
    return {
      ...question,
      id: index < quiz.questions.length ? question.id : `practice-${index}`,
      quizId: id,
      prompt: `${title}, question ${index + 1}. ${question.prompt}`,
    };
  }
  const additional = Array.from({ length: count - 1 }, (_, index) => questionAt(index + 1));
  copy.questions = [questionAt(0), ...additional];
  copy.quiz.questionIds = [copy.questions[0].id, ...additional.map(({ id }) => id)];
  return copy;
}

export async function availablePort() {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, "listening");
  const address = probe.address();
  await new Promise<void>((resolve, reject) => {
    probe.close((error) => error ? reject(error) : resolve());
  });
  if (!address || typeof address === "string") throw new Error("Expected a TCP port.");
  return address.port;
}

export const test = base.extend<{ learner: LearnerFixture }>({
  learner: async ({ browserName }, use) => {
    const directory = await createRetryRunbookFixtures();
    const published = join(directory, "published");
    const file = join(published, "retry.json");
    try {
      const quiz: PublishedQuizPackage = JSON.parse(await readFile(file, "utf8"));
      const source = quiz.sourceFiles[0];
      // Synthetic evidence deliberately exercises wrapping without opening the source.
      source.path = `runbooks/${"synthetic-retry-path-".repeat(8)}policy.md`;
      const publish = async (version: PublishedQuizPackage) => {
        // These approvals belong exclusively to the synthetic browser fixture.
        for (const question of version.questions) {
          question.review.contentDigest = computeReviewedContentDigest(version, question.id);
        }
        const target = version.quiz.id === quiz.quiz.id ? file : join(published, `${version.quiz.id}.json`);
        const temporary = `${target}.tmp`;
        await writeFile(temporary, JSON.stringify(version));
        await rename(temporary, target);
      };
      await publish(quiz);

      const port = await availablePort();
      const url = `http://${host}:${port}`;
      const server = spawn(process.execPath, [entry, "--published", published, "--port", String(port)], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      const stopped = once(server, "close");
      let errors = "";
      server.stderr.setEncoding("utf8").on("data", (chunk: string) => { errors += chunk; });
      try {
        const started = once(server.stdout, "data", { signal: AbortSignal.timeout(5000) });
        await Promise.race([
          started,
          stopped.then(([code]) => { throw new Error(`Quiz server exited during ${browserName} setup (${code}). ${errors}`); }),
        ]);
        await use({ quiz, url, file, publish });
      } finally {
        server.kill("SIGINT");
        await stopped;
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});
