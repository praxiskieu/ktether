import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { publishApprovedPackage } from "@quiz/cli";
import { formatValidationErrors } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import { createAdditionalTopicFixtures } from "../synthetic-topics/create-fixtures.mjs";
import { createRetryRunbookFixtures } from "./create-fixtures.mjs";

const entry = fileURLToPath(new URL("../../apps/server/dist/index.js", import.meta.url));
const usage = "Usage: npm run demo -- [--port <1-65535>]";

export async function prepareDemoWorkspace() {
  const directory = await createRetryRunbookFixtures({ includeContractFixtures: false });
  try {
    const reviewedPath = join(directory, "drafts", "retry.reviewed.json");
    const reviewed = JSON.parse(await readFile(reviewedPath, "utf8"));
    const additional = await createAdditionalTopicFixtures(directory);
    if (!additional.ok) {
      console.error(formatValidationErrors(additional));
      throw new Error("Could not prepare the synthetic topics.");
    }
    const fixtures = [
      { configPath: join(directory, "quiz.config.json"), reviewedPath, reviewed },
      ...additional.value,
    ];

    for (const fixture of fixtures) {
      // Compute approval digests only for the demo's generated synthetic review records.
      for (const question of fixture.reviewed.questions) {
        if (question.review.status !== "approved") continue;
        if (question.review.reviewerName !== "Synthetic schema fixture") {
          throw new Error("Expected a synthetic approval fixture.");
        }
        question.review.contentDigest = computeReviewedContentDigest(fixture.reviewed, question.id);
      }

      const exported = await publishApprovedPackage(fixture.reviewed, { configPath: fixture.configPath });
      if (!exported.ok) {
        console.error(formatValidationErrors(exported));
        throw new Error("Could not export the synthetic demo.");
      }
      await writeFile(fixture.reviewedPath, JSON.stringify(fixture.reviewed, null, 2) + "\n");
    }
    return directory;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

export async function runDemo(args = process.argv.slice(2)) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        help: { type: "boolean", short: "h" },
        port: { type: "string" },
      },
    }));
  } catch {
    console.error(`Invalid demo arguments. ${usage}`);
    return 2;
  }
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (values.port !== undefined && (!/^\d{1,5}$/.test(values.port)
    || Number(values.port) < 1 || Number(values.port) > 65535)) {
    console.error("Invalid --port. Enter a whole number from 1 to 65535.");
    return 2;
  }

  let directory;
  let server;
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    server?.kill(signal);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  try {
    directory = await prepareDemoWorkspace();
    if (stopping) return 0;

    console.log(`Synthetic demo workspace: ${directory}`);
    console.log("Open the loopback URL printed by the server. Press Ctrl+C to stop the demo.");
    const serverArgs = [entry, "--published", join(directory, "published")];
    if (values.port !== undefined) serverArgs.push("--port", values.port);
    server = spawn(process.execPath, serverArgs, { stdio: "inherit" });
    const [code] = await once(server, "close");
    return code ?? (stopping ? 0 : 1);
  } catch {
    console.error("Could not prepare or start the synthetic demo. Check that Git and the built workspaces are available.");
    return 1;
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

if (import.meta.main) process.exitCode = await runDemo();
