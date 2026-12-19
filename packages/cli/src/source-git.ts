import { execFile } from "node:child_process";
import { basename, dirname, isAbsolute } from "node:path";
import { promisify } from "node:util";
import { SourcePathError } from "./source-selection.js";

const run = promisify(execFile);

export function hasErrorCode(error: unknown, code: string | number): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function sourceGit() {
  // Inherited repository overrides can point Git at a different working tree.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  env.GIT_OPTIONAL_LOCKS = "0";
  env.LC_ALL = "C";
  return (cwd: string, args: string[]) => run("git", args, { cwd, env });
}

function isOutsideRepository(error: unknown): boolean {
  return hasErrorCode(error, 128) && error !== null && typeof error === "object" && "stderr" in error
    && typeof error.stderr === "string" && error.stderr.startsWith("fatal: not a git repository ");
}

export function createGitIgnoreCheck(): (absolute: string) => Promise<boolean> {
  const standaloneDirectories = new Set<string>();
  const git = sourceGit();

  return async (absolute) => {
    const parent = dirname(absolute);
    if (standaloneDirectories.has(parent)) return false;

    try {
      // The ./ prefix keeps filenames beginning with a colon or dash literal.
      await git(parent, ["check-ignore", "--quiet", "--no-index", "--", `./${basename(absolute)}`]);
      return true;
    } catch (error) {
      if (hasErrorCode(error, 1)) return false;
      if (isOutsideRepository(error)) {
        standaloneDirectories.add(parent);
        return false;
      }
      throw new SourcePathError("source_git_ignore_failed");
    }
  };
}

type Git = ReturnType<typeof sourceGit>;
type SourceOrigin = { kind: "git"; gitCommit: string | null } | { kind: "markdown" };

async function readHead(git: Git, directory: string): Promise<string | null> {
  try {
    const { stdout } = await git(directory, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
    const commit = stdout.trim();
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error("Unexpected Git commit format.");
    return commit;
  } catch (error) {
    if (!hasErrorCode(error, 1)) throw error;
    // An unresolved symbolic branch is unborn. A broken commit or detached HEAD is an error.
    const { stdout } = await git(directory, ["symbolic-ref", "--quiet", "HEAD"]);
    try {
      await git(directory, ["rev-parse", "--verify", "--quiet", "--end-of-options", stdout.trim()]);
    } catch (refError) {
      if (hasErrorCode(refError, 1)) return null;
      throw refError;
    }
    throw error;
  }
}

export function createSourceOriginLookup(): (absolute: string) => Promise<SourceOrigin> {
  const git = sourceGit();
  const originsByDirectory = new Map<string, SourceOrigin>();
  const commitsByWorktree = new Map<string, string | null>();

  return async (absolute) => {
    const directory = dirname(absolute);
    const cached = originsByDirectory.get(directory);
    if (cached) return cached;

    let worktree: string;
    try {
      const { stdout } = await git(directory, ["rev-parse", "--show-toplevel"]);
      worktree = stdout.replace(/\r?\n$/, "");
      if (!isAbsolute(worktree)) throw new Error("Unexpected Git worktree path.");
    } catch (error) {
      if (!isOutsideRepository(error)) throw error;
      const origin = { kind: "markdown" } as const;
      originsByDirectory.set(directory, origin);
      return origin;
    }

    let gitCommit = commitsByWorktree.get(worktree);
    if (gitCommit === undefined) {
      gitCommit = await readHead(git, worktree);
      commitsByWorktree.set(worktree, gitCommit);
    }
    const origin = { kind: "git", gitCommit } as const;
    originsByDirectory.set(directory, origin);
    return origin;
  };
}
