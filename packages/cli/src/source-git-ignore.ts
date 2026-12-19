import { execFile } from "node:child_process";
import { basename, dirname } from "node:path";
import { promisify } from "node:util";
import { SourcePathError } from "./source-selection.js";

const run = promisify(execFile);

export function hasErrorCode(error: unknown, code: string | number): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

export function createGitIgnoreCheck(): (absolute: string) => Promise<boolean> {
  const standaloneDirectories = new Set<string>();
  // Inherited repository overrides can point Git at a different working tree.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  env.GIT_OPTIONAL_LOCKS = "0";
  env.LC_ALL = "C";

  return async (absolute) => {
    const parent = dirname(absolute);
    if (standaloneDirectories.has(parent)) return false;

    try {
      // The ./ prefix keeps filenames beginning with a colon or dash literal.
      await run("git", ["check-ignore", "--quiet", "--no-index", "--", `./${basename(absolute)}`], {
        cwd: parent, env,
      });
      return true;
    } catch (error) {
      if (hasErrorCode(error, 1)) return false;
      if (hasErrorCode(error, 128) && error && typeof error === "object" && "stderr" in error
        && typeof error.stderr === "string" && error.stderr.startsWith("fatal: not a git repository ")) {
        standaloneDirectories.add(parent);
        return false;
      }
      throw new SourcePathError("source_git_ignore_failed");
    }
  };
}
