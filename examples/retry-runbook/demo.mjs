import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { publishApprovedPackage } from "@quiz/cli";
import { formatValidationErrors } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import { createRetryRunbookFixtures } from "./create-fixtures.mjs";

const entry = fileURLToPath(new URL("../../apps/server/dist/index.js", import.meta.url));
const usage = "Usage: npm run demo -- [--port <1-65535>]";

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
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
    directory = await createRetryRunbookFixtures({ includeContractFixtures: false });
    const reviewedPath = join(directory, "drafts", "retry.reviewed.json");
    const reviewed = JSON.parse(await readFile(reviewedPath, "utf8"));
    // Complete the placeholders in the generated synthetic review fixture only.
    for (const question of reviewed.questions) {
      if (question.review.status !== "approved") continue;
      if (question.review.reviewerName !== "Synthetic schema fixture") {
        throw new Error("Expected a synthetic approval fixture.");
      }
      question.review.contentDigest = computeReviewedContentDigest(reviewed, question.id);
    }

    const exported = await publishApprovedPackage(reviewed, { configPath: join(directory, "quiz.config.json") });
    if (!exported.ok) {
      console.error(formatValidationErrors(exported));
      return 1;
    }
    await writeFile(reviewedPath, JSON.stringify(reviewed, null, 2) + "\n");
    if (stopping) return 0;

    console.log(`Synthetic demo workspace: ${directory}`);
    console.log("Open the loopback URL printed by the server. Press Ctrl+C to stop the demo.");
    const args = [entry, "--published", join(directory, "published")];
    if (values.port !== undefined) args.push("--port", values.port);
    server = spawn(process.execPath, args, { stdio: "inherit" });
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

process.exitCode = await main();
