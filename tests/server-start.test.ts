import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";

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

test("loads the selected published directory, serves the production page, and releases the port on SIGINT", async () => {
  const port = await availablePort();
  const directory = await mkdtemp(join(tmpdir(), "quiz-server-"));
  const url = `http://${host}:${port}`;
  await mkdir(join(directory, "selected"));
  await writeFile(join(directory, "selected", "synthetic-package.json"), 'malformed "DUMMY-SECRET-BODY"');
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
