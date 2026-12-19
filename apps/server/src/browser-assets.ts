import { lstat, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";

export async function findBrowserBuild(directory: string) {
  try {
    if (!(await lstat(directory)).isDirectory()) return;
    const root = await realpath(directory);
    if ((await lstat(join(root, "index.html"))).isFile()) return root;
  } catch {
    return undefined;
  }
}

export function registerBrowserAssets(server: FastifyInstance, root: string) {
  server.register(fastifyStatic, {
    root,
    dotfiles: "ignore",
    async onFile(path, stat) {
      // Verify the selected file still resolves inside the build without following a symbolic link.
      const resolved = await realpath(path).catch(() => undefined);
      if (!stat.isFile() || resolved !== path || !resolved.startsWith(root + sep)) {
        throw Object.assign(new Error("Browser asset unavailable."), { statusCode: 404 });
      }
    },
  });
}
