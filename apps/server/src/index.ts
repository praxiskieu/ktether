import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { formatValidationErrors } from "@quiz/core";
import fastify from "fastify";
import { findBrowserBuild, registerBrowserAssets } from "./browser-assets.js";
import { loadPublishedPackageIndex } from "./published-package-index.js";
import { quizRoutes } from "./quiz-routes.js";

const host = "127.0.0.1";
const defaultPort = "4317";
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
const usage = "Usage: npm start -- [--published <directory>] [--port <1-65535>]";

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        help: { type: "boolean", short: "h" },
        port: { type: "string", default: defaultPort },
        published: { type: "string", default: "./published" },
      },
    }));
  } catch {
    console.error(`Invalid server arguments. ${usage}`);
    return 2;
  }

  if (values.help) {
    console.log(usage);
    return 0;
  }

  const port = Number(values.port);
  if (!/^\d{1,5}$/.test(values.port) || port < 1 || port > 65535) {
    console.error("Invalid --port. Enter a whole number from 1 to 65535.");
    return 2;
  }
  if (values.published.trim() === "") {
    console.error("Invalid --published. Enter a directory path.");
    return 2;
  }

  const browserBuild = await findBrowserBuild(webDist);
  if (!browserBuild) {
    console.error("Browser build is unavailable. Run npm run build and try again.");
    return 1;
  }

  // Published exports support quiz IDs up to 120 characters.
  const server = fastify({ logger: false, routerOptions: { maxParamLength: 120 } });
  const allowedHost = `${host}:${port}`;
  server.addHook("onRequest", async (request, reply) => {
    const hosts = request.raw.headersDistinct.host;
    if (hosts?.length === 1 && (hosts[0] === allowedHost || (port === 80 && hosts[0] === host))) return;
    return reply.code(400).send({ error: "invalid_host" });
  });
  registerBrowserAssets(server, browserBuild);
  const index = await loadPublishedPackageIndex(values.published);
  server.decorate("publishedPackages", index.packages);
  server.register(quizRoutes);
  for (const failure of index.diagnostics) {
    console.error(formatValidationErrors(failure));
  }

  let address: string;
  try {
    address = await server.listen({ host, port });
  } catch (error) {
    await server.close().catch(() => undefined);
    if (error instanceof Error && "code" in error && error.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use on ${host}. Stop the other process or choose a different --port.`);
    } else {
      console.error(`Could not start the local server on ${host}:${port}. Check that the port and browser build are available.`);
    }
    return 1;
  }

  return new Promise<number>((resolve) => {
    let closing = false;
    const stop = async () => {
      if (closing) return;
      closing = true;
      try {
        await server.close();
        resolve(0);
      } catch {
        console.error("Could not close the local quiz server cleanly.");
        resolve(1);
      } finally {
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
      }
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    console.log(`Quiz server listening at ${address}`);
  });
}

process.exitCode = await main();
