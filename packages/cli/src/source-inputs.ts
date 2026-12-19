import { Buffer } from "node:buffer";
import { realpath, type FileHandle } from "node:fs/promises";
import { basename, relative, resolve, sep } from "node:path";
import { validationFailure, type ValidationResult } from "@quiz/core";
import { isContained } from "./path-scope.js";
import type { ProjectConfig } from "./project-config.js";
import { createGitIgnoreCheck, hasErrorCode } from "./source-git.js";
import { SourcePathError, walkSourceSelection, type ResolvedSourceSelection } from "./source-selection.js";

const defaultExtensions = [
  ".md", ".mdx", ".txt", ".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".java", ".rs",
  ".json", ".yaml", ".yml", ".toml", ".sql",
];
const excludedNames = new Set([".git", ".env", ".aws", ".ssh", "node_modules", "vendor", "dist", "build"]);

export interface CollectedSourceInput {
  rootId: string;
  path: string;
  bytes: Buffer;
}

export interface CollectedSourceInputs extends Omit<ResolvedSourceSelection, "files"> {
  files: CollectedSourceInput[];
  totalBytes: number;
}

async function workspacePaths(config: ProjectConfig): Promise<Set<string>> {
  const workspace = await realpath(config.projectDirectory);
  const excluded = new Set<string>();
  for (const path of Object.values(config.paths)) {
    excluded.add(path);
    excluded.add(resolve(workspace, relative(config.projectDirectory, path)));
    try {
      excluded.add(await realpath(path));
    } catch (error) {
      if (!hasErrorCode(error, "ENOENT")) throw error;
    }
  }
  return excluded;
}

function isExcluded(absolute: string, workspaces: ReadonlySet<string>): boolean {
  for (const workspace of workspaces) {
    if (isContained(workspace, absolute)) return true;
  }
  return absolute.split(sep).some((segment) => {
    const name = segment.toLowerCase();
    return excludedNames.has(name) || name.startsWith(".env.") || name.endsWith(".pem") || name.endsWith(".key");
  });
}

async function readBoundedText(handle: FileHandle, buffer: Buffer): Promise<Buffer> {
  const maxBytes = buffer.length - 1;
  if ((await handle.stat({ bigint: true })).size > BigInt(maxBytes)) {
    throw new SourcePathError("source_file_too_large");
  }

  let offset = 0;
  while (offset < buffer.length) {
    const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  if (offset > maxBytes) throw new SourcePathError("source_file_too_large");

  const bytes = buffer.subarray(0, offset);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SourcePathError("source_unsupported");
  }
  if (/\p{Cc}/u.test(text.replace(/[\t\n\r\f]/g, ""))) {
    throw new SourcePathError("source_unsupported");
  }
  return Buffer.from(bytes);
}

/** Collects exact, bounded text bytes from the validated selections. */
export async function collectSourceInputs(
  config: ProjectConfig,
  { filesOnly = false, expectedRootPaths }: { filesOnly?: boolean; expectedRootPaths?: ReadonlyMap<string, string> } = {},
): Promise<ValidationResult<CollectedSourceInputs>> {
  let workspaces: Set<string>;
  try {
    workspaces = await workspacePaths(config);
  } catch {
    return validationFailure("collect", [{ code: "source_workspace_unreadable" }]);
  }

  const extensions = [...defaultExtensions, ...config.collectionConfig.additionalExtensions.map((ext) => ext.toLowerCase())];
  const ignoredByGit = createGitIgnoreCheck();
  const { maxFileBytes, maxFiles, maxTotalBytes } = config.collectionConfig;
  const buffer = Buffer.allocUnsafe(maxFileBytes + 1);
  const files: CollectedSourceInput[] = [];
  let totalBytes = 0;

  const selection = await walkSourceSelection(config, {
    filesOnly,
    expectedRootPaths,
    async checkPath(absolute, directory) {
      if (isExcluded(absolute, workspaces)) throw new SourcePathError("source_excluded");
      const name = basename(absolute).toLowerCase();
      if (!directory && !extensions.some((ext) => name.length > ext.length && name.endsWith(ext))) {
        throw new SourcePathError("source_unsupported");
      }
      if (await ignoredByGit(absolute)) throw new SourcePathError("source_excluded");
    },
    async acceptFile(rootId, path, openFile) {
      const handle = await openFile();
      let bytes: Buffer;
      try {
        bytes = await readBoundedText(handle, buffer);
      } finally {
        await handle.close();
      }

      if (files.length >= maxFiles) throw new SourcePathError("source_count_limit");
      if (totalBytes + bytes.length > maxTotalBytes) throw new SourcePathError("source_total_limit");
      files.push({ rootId, path, bytes });
      totalBytes += bytes.length;
    },
  });

  if (!selection.ok) return selection;
  const { files: _handles, ...metadata } = selection.value;
  return { ok: true, value: { ...metadata, files, totalBytes } };
}
