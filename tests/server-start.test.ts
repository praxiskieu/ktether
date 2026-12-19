import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { PublishedQuizPackage } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import fastify from "fastify";
import { expect, test } from "vitest";
import { loadPublishedPackageIndex } from "../apps/server/src/published-package-index.js";
import { quizRoutes } from "../apps/server/src/quiz-routes.js";
import { draftQuiz } from "./fixtures/draft-quiz.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";

const run = promisify(execFile);
const entry = fileURLToPath(new URL("../apps/server/dist/index.js", import.meta.url));
const host = "127.0.0.1";

async function availablePort() {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, "listening");
  const address = probe.address();
  await promisify(probe.close.bind(probe))();
  if (!address || typeof address === "string") throw new Error("Expected a TCP port");
  return String(address.port);
}

test("npm start forwards help to the production server", async () => {
  const { stdout, stderr } = await run("npm", ["--silent", "start", "--", "--help"]);
  expect(stdout).toContain("npm start -- [--published <directory>] [--port <1-65535>]");
  expect(stderr).toBe("");
});

test.each(["0", "65536", "4317.5", "0x10"])("rejects an invalid port (%s)", async (port) => {
  await expect(run(process.execPath, [entry, "--port", port])).rejects.toMatchObject({
    code: 2,
    stderr: "Invalid --port. Enter a whole number from 1 to 65535.\n",
  });
});

test("serves the quiz APIs and production page and releases the port on SIGINT", async () => {
  const port = await availablePort();
  const directory = await mkdtemp(join(tmpdir(), "quiz-server-"));
  const url = `http://${host}:${port}`;
  const selected = join(directory, "selected");
  await mkdir(selected);
  await writeFile(join(selected, "synthetic-package.json"), 'malformed "DUMMY-SECRET-BODY"');
  const draft = structuredClone(draftQuiz);
  draft.quiz.id = "draft-quiz";
  for (const question of draft.questions) question.quizId = draft.quiz.id;
  await writeFile(join(selected, "draft.json"), JSON.stringify(draft));
  await writeFile(join(directory, "synthetic-source.json"), '{"marker":"DUMMY-PRIVATE-SOURCE"}');
  const original = structuredClone(publishedQuiz);
  const [question] = original.questions;
  const quizId = `quiz-${"a".repeat(115)}`;
  question.quizId = quizId;
  const approved: PublishedQuizPackage = {
    ...original,
    quiz: { ...original.quiz, id: quizId, questionIds: [question.id] },
    questions: [question],
  };
  // The structural fixture uses a placeholder digest. Record the expected digest for this synthetic case.
  question.review.contentDigest = computeReviewedContentDigest(approved, question.id);
  await writeFile(join(selected, "approved.json"), JSON.stringify(approved));
  const server = spawn(process.execPath, [entry, "--published", "./selected", "--port", port], {
    cwd: directory,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(server, "close");
  let diagnostics = "";
  server.stderr.setEncoding("utf8").on("data", (chunk: string) => { diagnostics += chunk; });

  try {
    const started = once(server.stdout, "data", { signal: AbortSignal.timeout(5000) });
    const message = await Promise.race([
      started.then(([chunk]) => String(chunk)),
      stopped.then(([code]) => { throw new Error(`Server exited during startup (${code})`); }),
    ]);
    expect(message).toContain(`Quiz server listening at ${url}`);

    const page = await fetch(url);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(await page.text()).toContain("<h1>Quiz</h1>");

    const catalogue = await fetch(`${url}/api/v1/quizzes`);
    expect(catalogue.status).toBe(200);
    expect(catalogue.headers.get("content-type")).toMatch(/^application\/json\b/);
    expect(catalogue.headers.get("cache-control")).toBe("no-store");
    expect(await catalogue.json()).toEqual([{
      id: quizId,
      title: "Retry procedure",
      product: "Synthetic retry service",
      audience: "engineering",
      learningGoal: "Identify steps to take before a retry",
      contentVersion: "1",
      questionCount: 1,
    }]);

    const detail = await fetch(`${url}/api/v1/quizzes/${quizId}`);
    expect(detail.status).toBe(200);
    expect(detail.headers.get("content-type")).toMatch(/^application\/json\b/);
    expect(detail.headers.get("cache-control")).toBe("no-store");
    expect(await detail.json()).toEqual(approved);

    for (const unavailableId of ["missing", "draft-quiz", "approved.json", "../synthetic-source.json"]) {
      const response = await fetch(`${url}/api/v1/quizzes/${encodeURIComponent(unavailableId)}`);
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toMatch(/^application\/json\b/);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "quiz_not_found" });
    }

    const unpublishedRoute = await fetch(`${url}/synthetic-package.json`);
    expect(unpublishedRoute.status).toBe(404);
    await unpublishedRoute.text();

    await expect(run(process.execPath, [entry, "--port", port], { timeout: 5000 })).rejects.toMatchObject({
      code: 1,
      stderr: `Port ${port} is already in use on ${host}. Stop the other process or choose a different --port.\n`,
    });

    const closed = once(server, "close", { signal: AbortSignal.timeout(5000) });
    expect(server.kill("SIGINT")).toBe(true);
    await expect(closed).resolves.toEqual([0, null]);
    expect(diagnostics).toContain("published_file_invalid (publishedFile synthetic-package.json)");
    expect(diagnostics).toContain("invalid_json");
    expect(diagnostics).not.toContain("DUMMY-SECRET-BODY");

    const rebound = createServer();
    rebound.listen(Number(port), host);
    await once(rebound, "listening");
    await promisify(rebound.close.bind(rebound))();
  } finally {
    server.kill("SIGKILL");
    await stopped;
    await rm(directory, { recursive: true, force: true });
  }
}, 15000);

test("returns an empty JSON list for an empty published directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "quiz-empty-catalogue-"));
  const server = fastify();
  try {
    const index = await loadPublishedPackageIndex(directory);
    server.decorate("publishedPackages", index.packages);
    await server.register(quizRoutes);

    const response = await server.inject({ method: "GET", url: "/api/v1/quizzes" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json\b/);
    expect(response.json()).toEqual([]);
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
