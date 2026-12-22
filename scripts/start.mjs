import { lstat } from "node:fs/promises";
import { parseArgs } from "node:util";

const usage = "Usage: npm start -- [--config <file>] [--published <directory>] [--port <1-65535>]";

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        help: { type: "boolean", short: "h" },
        config: { type: "string" },
        published: { type: "string" },
        port: { type: "string" },
      },
    }));
  } catch {
    console.error(`Invalid start arguments. ${usage}`);
    return 2;
  }
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (values.config !== undefined && values.config.trim() === "") {
    console.error("Invalid --config. Enter a configuration file path.");
    return 2;
  }

  let { published, port } = values;
  if (values.config !== undefined) {
    const { loadProjectConfig } = await import("@quiz/cli");
    const config = await loadProjectConfig(values.config);
    if (!config.ok) {
      const { formatValidationErrors } = await import("@quiz/core");
      console.error(formatValidationErrors(config));
      return 1;
    }
    published ??= config.value.paths.published;
    port ??= String(config.value.server.port);
  }

  const args = port === undefined ? [] : ["--port", port];
  if (published === undefined && await defaultPublishedIsMissing()) {
    const { runDemo } = await import("../examples/retry-runbook/demo.mjs");
    return runDemo(args);
  }
  if (published !== undefined) args.push("--published", published);
  const { startServer } = await import("../apps/server/dist/index.js");
  return startServer(args);
}

async function defaultPublishedIsMissing() {
  try {
    await lstat("./published");
    return false;
  } catch (error) {
    return error?.code === "ENOENT";
  }
}

process.exitCode = await main();
