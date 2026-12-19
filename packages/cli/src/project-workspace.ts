import { lstat, mkdir, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { scopedPath } from "./path-scope.js";
import type { ProjectConfig } from "./project-config.js";
import { hasErrorCode } from "./source-git.js";

export async function ensureLocalDirectory(directory: string, create: boolean): Promise<void> {
  if (create) {
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error) {
      if (!hasErrorCode(error, "EEXIST")) throw error;
    }
  }
  if (!(await lstat(directory)).isDirectory() || await realpath(directory) !== directory) {
    throw new Error("Workspace path contains a non-directory or symbolic link.");
  }
}

export async function resolveWorkspaceDirectory(
  config: ProjectConfig, key: keyof ProjectConfig["paths"], create: boolean,
): Promise<string> {
  const project = await realpath(config.projectDirectory);
  const path = relative(config.projectDirectory, config.paths[key]);
  if (path === "" || scopedPath(project, path) === undefined) throw new Error("Invalid workspace path.");

  let directory = project;
  for (const segment of path.split(sep)) {
    directory = join(directory, segment);
    await ensureLocalDirectory(directory, create);
  }
  return directory;
}
