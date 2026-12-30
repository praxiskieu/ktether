import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { get, type IncomingMessage } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { checkPublishedSources } from "@quiz/cli";
import type { PublishedQuizPackage } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import fastify from "fastify";
import { expect, test } from "vitest";
import { findBrowserBuild, registerBrowserAssets } from "../apps/server/src/browser-assets.js";
import { createPublishedPackageReader } from "../apps/server/src/published-package-index.js";
import { quizRoutes } from "../apps/server/src/quiz-routes.js";
import { draftQuiz } from "./fixtures/draft-quiz.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";

const run = promisify(execFile);
const entry = fileURLToPath(new URL("../apps/server/dist/index.js", import.meta.url));
const containerEntry = fileURLToPath(new URL("../apps/server/dist/container.js", import.meta.url));
const demo = fileURLToPath(new URL("../examples/retry-runbook/demo.mjs", import.meta.url));
const start = fileURLToPath(new URL("../scripts/start.mjs", import.meta.url));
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

test("npm start documents the configuration and server arguments", async () => {
  const { stdout, stderr } = await run("npm", ["--silent", "start", "--", "--help"]);
  expect(stdout).toContain("npm start -- [--config <file>] [--published <directory>] [--port <1-65535>]");
  expect(stderr).toBe("");
});

test.each(["0", "65536", "4317.5", "0x10"])("rejects an invalid port (%s)", async (port) => {
  await expect(run(process.execPath, [entry, "--port", port])).rejects.toMatchObject({
    code: 2,
    stderr: "Invalid --port. Enter a whole number from 1 to 65535.\n",
  });
});

test.each([false, true])("container serves mounted quizzes and verifies configured hosts (Vercel=%s)", async (onVercel) => {
  const port = await availablePort();
  const directory = await mkdtemp(join(tmpdir(), "quiz-container-"));
  const quiz = structuredClone(publishedQuiz);
  for (const question of quiz.questions) {
    question.review.contentDigest = computeReviewedContentDigest(quiz, question.id);
  }
  await writeFile(join(directory, "quiz.json"), JSON.stringify(quiz));
  const server = spawn(process.execPath, [containerEntry], {
    env: {
      ...process.env,
      PORT: port,
      KTETHER_PUBLISHED_DIR: directory,
      KTETHER_ALLOWED_HOSTS: " quiz.example.test, practice.example.test ",
      VERCEL: onVercel ? "1" : "",
      VERCEL_URL: "quiz-abcdef-team.vercel.app",
      VERCEL_BRANCH_URL: "quiz-git-main-team.vercel.app",
      VERCEL_PROJECT_PRODUCTION_URL: "quiz.vercel.app",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(server, "close");

  try {
    const [message] = await once(server.stdout, "data", { signal: AbortSignal.timeout(5000) });
    expect(String(message)).toContain(`Quiz server listening at http://0.0.0.0:${port}`);

    const url = `http://${host}:${port}`;
    const page = await fetch(url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Ktether - KnowledgeTether");

    const deploymentStatus = onVercel ? 200 : 400;
    for (const [authority, status] of [
      ["quiz.example.test", 200],
      ["Practice.Example.Test", 200],
      ["quiz-abcdef-team.vercel.app", deploymentStatus],
      ["quiz-git-main-team.vercel.app", deploymentStatus],
      ["quiz.vercel.app", deploymentStatus],
      ["other.vercel.app", 400],
    ] as const) {
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        get(`${url}/api/v1/quizzes`, { headers: { host: authority } }, resolve).once("error", reject);
      });
      expect(response.statusCode).toBe(status);
      const body = JSON.parse(await text(response));
      if (status === 200) expect(body).toMatchObject([{ id: quiz.quiz.id, questionCount: quiz.questions.length }]);
      else expect(body).toEqual({ error: "invalid_host" });
    }
    server.kill("SIGTERM");
    await expect(stopped).resolves.toEqual([0, null]);
  } finally {
    server.kill("SIGTERM");
    await stopped;
    await rm(directory, { recursive: true, force: true });
  }
});

test.each([
  ["demo", demo],
  ["start without a published directory", start],
])("%s serves synthetic evidence and removes its workspace on SIGINT", async (_label, script) => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-demo-test-"));
  const port = await availablePort();
  const url = `http://${host}:${port}`;
  const sentinel = join(directory, "quiz.config.json");
  await writeFile(sentinel, "existing user file");
  const child = spawn(process.execPath, [script, "--port", port], {
    cwd: directory,
    env: { PATH: process.env.PATH, TMPDIR: directory },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  let diagnostics = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { diagnostics += chunk; });
  const stopped = once(child, "close");
  const ready = new Promise<void>((resolve) => {
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      if (output.includes(`Quiz server listening at ${url}`)) resolve();
    });
  });

  try {
    await Promise.race([
      ready,
      stopped.then(([code]) => { throw new Error(`Demo exited during startup (${code}). ${diagnostics}`); }),
      new Promise<never>((_, reject) => {
        const timeout = AbortSignal.timeout(7000);
        timeout.addEventListener("abort", () => reject(new Error("Demo did not start.")), { once: true });
      }),
    ]);
    expect(output).toContain("Press Ctrl+C to stop the demo.");
    const catalogue = await fetch(`${url}/api/v1/quizzes`);
    expect(catalogue.status).toBe(200);
    expect(await catalogue.json()).toMatchObject([
      { id: "deployment-rollback", questionCount: 2 },
      { id: "incident-handoff", questionCount: 2 },
      { id: "retry-quiz", questionCount: 2 },
    ]);
    const workspace = output.match(/^Synthetic demo workspace: (.+)$/m)?.[1];
    if (!workspace) throw new Error("Expected a synthetic demo workspace.");
    expect(workspace.startsWith(join(directory, "quiz-retry-runbook-"))).toBe(true);
    for (const [quizId, configFile] of [
      ["deployment-rollback", "deployment-rollback.config.json"],
      ["incident-handoff", "incident-handoff.config.json"],
      ["retry-quiz", "quiz.config.json"],
    ]) {
      const response = await fetch(`${url}/api/v1/quizzes/${quizId}`);
      const published: PublishedQuizPackage = await response.json();
      expect(response.status).toBe(200);
      expect(published.questions.map((question) => question.type)).toEqual(["single_answer", "multiple_answer"]);
      for (const question of published.questions) {
        expect(question.review.reviewerName).toBe("Synthetic schema fixture");
        expect(question.sourceRefs.length).toBeGreaterThan(0);
      }
      for (const root of published.sourceSet.roots) {
        expect(root.path.startsWith(join(workspace, "sources") + "/")).toBe(true);
      }
      await expect(checkPublishedSources(published, join(workspace, configFile))).resolves.toMatchObject({ ok: true });
    }

    expect(child.kill("SIGINT")).toBe(true);
    await expect(stopped).resolves.toEqual([0, null]);
    await expect(lstat(workspace)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(sentinel, "utf8")).toBe("existing user file");
  } finally {
    child.kill("SIGTERM");
    await stopped;
    await rm(directory, { recursive: true, force: true });
  }
}, 15000);

test("uses the configured port and package directory and accepts explicit overrides", async () => {
  const directory = await mkdtemp(join(tmpdir(), "quiz-start-config-"));
  const port = await availablePort();
  const config = join(directory, "quiz.config.json");
  try {
    await writeFile(config, JSON.stringify({
      projectId: "synthetic-start",
      sourceRoots: [{ id: "offline", path: join(directory, "missing-source") }],
      selectedPaths: [{ rootId: "offline", path: "." }],
      topic: draftQuiz.topic,
      requestedQuestionCount: 1,
      paths: { inputs: "inputs", drafts: "drafts", published: "selected" },
      server: { port: Number(port) },
    }));
    await mkdir(join(directory, "selected"));
    // An unsafe entry in the configured directory reports a diagnostic during startup.
    await writeFile(join(directory, "selected", "invalid.json"), "{");
    for (const overrides of [[], ["--port", await availablePort(), "--published", "missing"]]) {
      const expectedPort = overrides[1] ?? port;
      const server = spawn(process.execPath, [start, "--config", config, ...overrides], {
        cwd: directory,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const stopped = once(server, "close");
      let diagnostics = "";
      server.stderr.setEncoding("utf8").on("data", (chunk: string) => { diagnostics += chunk; });
      try {
        const [message] = await Promise.race([
          once(server.stdout, "data", { signal: AbortSignal.timeout(7000) }),
          stopped.then(([code]) => { throw new Error(`Server exited during startup (${code}). ${diagnostics}`); }),
        ]);
        const url = `http://${host}:${expectedPort}`;
        expect(String(message)).toContain(`Quiz server listening at ${url}`);
        expect(await (await fetch(`${url}/api/v1/quizzes`)).json()).toEqual([]);
        if (overrides.length) expect(diagnostics).toBe("");
        else expect(diagnostics).toContain("published_file_invalid");
      } finally {
        server.kill("SIGTERM");
        await stopped;
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 15000);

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
  const packageFile = join(selected, "approved.json");
  await writeFile(packageFile, JSON.stringify(approved));
  const server = spawn(process.execPath, [entry, "--published", "./selected", "--port", port], {
    cwd: directory,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(server, "close");
  let diagnostics = "";
  let output = "";
  server.stderr.setEncoding("utf8").on("data", (chunk: string) => { diagnostics += chunk; });
  server.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });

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
    const html = await page.text();
    expect(html).toContain("<title>Ktether - KnowledgeTether</title>");
    const entryScript = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
    if (!entryScript) throw new Error("The production page should reference a built script.");
    const script = await fetch(new URL(entryScript, url));
    expect(script.status).toBe(200);
    expect(await script.text()).toContain("Practice what matters");

    const authority = `${host}:${port}`;
    for (const { path, headers } of [
      { path: "/", headers: ["Host", "unexpected.example"] },
      { path: "/api/v1/quizzes", headers: ["Host", "127.0.0.1:1", "X-Forwarded-Host", authority] },
      { path: "/api/v1/quizzes", headers: ["Host", authority, "Host", "unexpected.example"] },
    ]) {
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        get(`${url}${path}`, { headers }, resolve).once("error", reject);
      });
      expect(response.statusCode).toBe(400);
      expect(JSON.parse(await text(response))).toEqual({ error: "invalid_host" });
    }

    const origin = "https://different-origin.example";
    const crossOrigin = await fetch(`${url}/api/v1/quizzes?probe=DUMMY-CREDENTIAL-MARKER`, {
      headers: { Origin: origin, Authorization: "Bearer DUMMY-CREDENTIAL-MARKER" },
    });
    expect(crossOrigin.status).toBe(200);
    expect(crossOrigin.headers.has("access-control-allow-origin")).toBe(false);
    await crossOrigin.text();
    const preflight = await fetch(`${url}/api/v1/quizzes`, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    });
    expect(preflight.headers.has("access-control-allow-origin")).toBe(false);
    await preflight.text();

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
    const loadedAttempt = await detail.json();
    expect(loadedAttempt).toEqual(approved);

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

    for (const path of ["/drafts/quiz.json", "/synthetic-source.json"]) {
      const response = await fetch(`${url}${path}`);
      expect(response.status).toBe(404);
      expect(await response.text()).not.toContain("DUMMY-PRIVATE-SOURCE");
    }
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = await fetch(`${url}/api/v1/quizzes/${quizId}`, { method });
      expect(response.status).toBe(404);
      await response.text();
    }

    const updated = structuredClone(approved);
    updated.quiz.contentVersion = "2";
    updated.questions[0].prompt = "Which document contains the updated retry steps?";
    updated.questions[0].review.contentDigest = computeReviewedContentDigest(updated, updated.questions[0].id);
    const pending = join(selected, "package.tmp");
    await writeFile(pending, JSON.stringify(updated));
    const detailUrl = `${url}/api/v1/quizzes/${quizId}`;
    expect(await (await fetch(detailUrl)).json()).toEqual(approved);

    await rename(pending, packageFile);
    const [newCatalogue, newDetail] = await Promise.all([fetch(`${url}/api/v1/quizzes`), fetch(detailUrl)]);
    expect(newCatalogue.headers.get("cache-control")).toBe("no-store");
    expect(newDetail.headers.get("cache-control")).toBe("no-store");
    expect(await newCatalogue.json()).toMatchObject([{ id: quizId, contentVersion: "2" }]);
    expect(await newDetail.json()).toEqual(updated);

    await unlink(packageFile);
    const [emptyCatalogue, withdrawn] = await Promise.all([fetch(`${url}/api/v1/quizzes`), fetch(detailUrl)]);
    expect(emptyCatalogue.status).toBe(200);
    expect(await emptyCatalogue.json()).toEqual([]);
    expect(withdrawn.status).toBe(404);
    expect(withdrawn.headers.get("cache-control")).toBe("no-store");
    expect(await withdrawn.json()).toEqual({ error: "quiz_not_found" });
    expect(loadedAttempt).toEqual(approved);

    await expect(run(process.execPath, [entry, "--port", port], { timeout: 5000 })).rejects.toMatchObject({
      code: 1,
      stderr: `Port ${port} is already in use on ${host}. Stop the other process or choose a different --port.\n`,
    });

    const closed = once(server, "close", { signal: AbortSignal.timeout(5000) });
    expect(server.kill("SIGINT")).toBe(true);
    await expect(closed).resolves.toEqual([0, null]);
    expect(diagnostics.match(/published_file_invalid \(publishedFile synthetic-package\.json\)/g)).toHaveLength(1);
    expect(diagnostics).toContain("invalid_json");
    expect(diagnostics).not.toContain("DUMMY-SECRET-BODY");
    expect(output + diagnostics).not.toContain("DUMMY-CREDENTIAL-MARKER");
    expect(output + diagnostics).not.toContain(question.prompt);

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
    await server.register(quizRoutes, { readPublishedPackages: createPublishedPackageReader(directory, console.error) });

    const response = await server.inject({ method: "GET", url: "/api/v1/quizzes" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json\b/);
    expect(response.json()).toEqual([]);
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("serves the project and upstream notices referenced by the browser bundle", async () => {
  const build = fileURLToPath(new URL("../apps/web/dist", import.meta.url));
  const server = fastify();
  try {
    registerBrowserAssets(server, build);
    const html = await server.inject("/");
    const script = html.body.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    if (!script) throw new Error("Expected the browser entry script in the built page.");
    const browser = await server.inject(script);
    expect(browser.statusCode).toBe(200);

    const files = [
      ["/assets/project-license.txt", new URL("../LICENSE", import.meta.url)],
      ["/assets/project-notice.txt", new URL("../NOTICE", import.meta.url)],
      ["/assets/vite-license.md", new URL("../node_modules/vite/LICENSE.md", import.meta.url)],
    ] as const;
    for (const [path, source] of files) {
      expect(browser.body).toContain(path);
      const served = await server.inject(path);
      expect(served.statusCode).toBe(200);
      expect(served.body).toBe(await readFile(source, "utf8"));
    }

    const dependencyNotice = "/assets/third-party-licenses.md";
    expect(browser.body).toContain(dependencyNotice);
    const bundled = await server.inject(dependencyNotice);
    expect(bundled.statusCode).toBe(200);
    for (const name of ["react", "react-dom", "scheduler"]) {
      const entry = bundled.body.split("\n## ").find((section) => section.startsWith(`${name} - `));
      const original = await readFile(new URL(`../node_modules/${name}/LICENSE`, import.meta.url), "utf8");
      expect(entry).toContain(original.trim());
    }
  } finally {
    await server.close();
  }
});

test("serves regular build assets and excludes path traversal and symbolic links", async () => {
  const directory = await mkdtemp(join(tmpdir(), "quiz-browser-assets-"));
  const build = join(directory, "dist");
  const privateFile = join(directory, "synthetic-source.txt");
  const server = fastify();
  try {
    await mkdir(join(build, "assets"), { recursive: true });
    await writeFile(join(build, "index.html"), "<title>Synthetic build</title>");
    await writeFile(join(build, "assets", "index.css"), "body { color: black }");
    await writeFile(privateFile, "DUMMY-PRIVATE-SOURCE");
    await symlink(privateFile, join(build, "assets", "linked.txt"));
    await symlink(directory, join(build, "linked-directory"), "dir");
    const root = await findBrowserBuild(build);
    if (!root) throw new Error("Expected the synthetic browser build to be available.");
    registerBrowserAssets(server, root);

    const stylesheet = await server.inject("/assets/index.css");
    expect(stylesheet.statusCode).toBe(200);
    expect(stylesheet.body).toBe("body { color: black }");

    for (const path of [
      `/${encodeURIComponent("../synthetic-source.txt")}`,
      "/assets/linked.txt",
      "/linked-directory/synthetic-source.txt",
    ]) {
      const response = await server.inject(path);
      expect([403, 404]).toContain(response.statusCode);
      expect(response.body).not.toContain("DUMMY-PRIVATE-SOURCE");
    }
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
