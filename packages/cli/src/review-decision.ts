import { createHash } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { chmod, lstat, mkdtemp, open, realpath, rename, rm, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { validationFailure, type ReviewedQuizDocument, type ValidationResult } from "@quiz/core";
import { validatePackageJson, validateReviewedPackage } from "@quiz/core/package-validation";
import { isContained } from "./path-scope.js";
import { loadProjectConfig } from "./project-config.js";
import { resolveWorkspaceDirectory } from "./project-workspace.js";
import { prepareReviewCandidates, type ReviewCandidate } from "./review-candidate.js";
import { hasErrorCode } from "./source-git.js";

interface ReviewSnapshot {
  path: string;
  bytes: Buffer;
  identity: BigIntStats;
  document: ReviewedQuizDocument;
}

function sameRevision(left: BigIntStats, right: BigIntStats): boolean {
  return right.isFile() && left.dev === right.dev && left.ino === right.ino && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}

/** Opens a working authoring document and captures its contents and file revision. */
export async function readReviewSnapshot(
  input: string, configPath?: string,
): Promise<ValidationResult<ReviewSnapshot>> {
  const loaded = await loadProjectConfig(configPath);
  if (!loaded.ok) return loaded;

  let path: string;
  try {
    const drafts = await resolveWorkspaceDirectory(loaded.value, "drafts", false);
    const absolute = resolve(input);
    const directory = await realpath(dirname(absolute));
    if (!isContained(drafts, directory)) {
      return validationFailure("review", [{ code: "review_input_outside_drafts" }]);
    }
    path = join(directory, basename(absolute));
  } catch {
    return validationFailure("review", [{ code: "input_unreadable" }]);
  }

  let bytes: Buffer;
  let identity: BigIntStats;
  let text: string;
  try {
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
    if (!O_NOFOLLOW || !O_NONBLOCK) throw new Error("Unsupported review open.");
    const handle = await open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    try {
      identity = await handle.stat({ bigint: true });
      if (!identity.isFile()) throw new Error("Review input is not a regular file.");
      bytes = await handle.readFile();
      if (!sameRevision(identity, await lstat(path, { bigint: true }))) {
        return validationFailure("review", [{ code: "review_input_changed" }]);
      }
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } finally {
      await handle.close();
    }
  } catch {
    return validationFailure("review", [{ code: "input_unreadable" }]);
  }

  const parsed = validatePackageJson(text, "reviewed");
  if (!parsed.ok) return parsed;
  return { ok: true, value: { path, bytes, identity, document: parsed.value } };
}

/** Records a candidate after explicit confirmation and after rechecking the file and live evidence. */
export async function persistReviewDecision(
  snapshot: ReviewSnapshot, confirmed: ReviewCandidate, configPath?: string,
): Promise<ValidationResult<undefined>> {
  return persistReviewDecisions(snapshot, [confirmed], configPath);
}

/** Revalidates and writes every decision from a confirmed batch in one replacement. */
export async function persistReviewDecisions(
  snapshot: ReviewSnapshot, confirmed: readonly ReviewCandidate[], configPath?: string,
): Promise<ValidationResult<undefined>> {
  const [first] = confirmed;
  const ids = confirmed.map(({ question }) => question.id);
  if (!first || new Set(ids).size !== ids.length
    || (first.decision === "approved" && !first.reviewer?.trim())
    || confirmed.some(({ decision, reviewer }) => decision !== first.decision || reviewer !== first.reviewer)) {
    return validationFailure("review", [{ code: "invalid_arguments" }]);
  }

  const { path } = snapshot;
  const directory = dirname(path);
  const lockKey = createHash("sha256").update(basename(path), "utf8").digest("hex");
  const lockPath = join(directory, `.review-${lockKey}.lock`);
  let lock: Awaited<ReturnType<typeof open>>;
  try {
    if (await realpath(directory) !== directory) {
      return validationFailure("review", [{ code: "review_input_changed" }]);
    }
    lock = await open(lockPath, "wx", 0o600);
  } catch (error) {
    return validationFailure("review", [{
      code: hasErrorCode(error, "EEXIST") ? "review_write_conflict" : "review_write_failed",
    }]);
  }

  let temporaryDirectory: string | undefined;
  try {
    if (!sameRevision(snapshot.identity, await lstat(path, { bigint: true }))) {
      return validationFailure("review", [{ code: "review_input_changed" }]);
    }
    const current = await readReviewSnapshot(path, configPath);
    if (!current.ok) return current;
    if (current.value.path !== path || !sameRevision(snapshot.identity, current.value.identity)
      || !snapshot.bytes.equals(current.value.bytes)) {
      return validationFailure("review", [{ code: "review_input_changed" }]);
    }

    const { document } = current.value;
    const candidates = await prepareReviewCandidates(document, ids, first.decision, configPath, first.reviewer);
    if (!candidates.ok) return candidates;
    if (candidates.value.some(({ candidateDigest }, index) => candidateDigest !== confirmed[index]?.candidateDigest)) {
      return validationFailure("review", [{ code: "review_input_changed" }]);
    }

    const questions = new Map(document.questions.map((question) => [question.id, question]));
    const reviewedAt = new Date().toISOString();
    for (const { question, candidateDigest } of candidates.value) {
      questions.get(question.id)!.review = first.decision === "approved"
        ? { status: "approved", reviewerName: first.reviewer!, reviewedAt, contentDigest: candidateDigest }
        : { status: "rejected" };
    }
    const validated = validateReviewedPackage(document);
    if (!validated.ok) return validated;

    temporaryDirectory = await mkdtemp(join(directory, ".review-"));
    const temporary = join(temporaryDirectory, "decision.json");
    const mode = Number(snapshot.identity.mode & 0o777n);
    await writeFile(temporary, JSON.stringify(document, null, 2) + "\n", { flag: "wx", mode, flush: true });
    await chmod(temporary, mode);
    if (await realpath(directory) !== directory || !sameRevision(snapshot.identity, await lstat(path, { bigint: true }))) {
      return validationFailure("review", [{ code: "review_input_changed" }]);
    }
    await rename(temporary, path);
    return { ok: true, value: undefined };
  } catch (error) {
    return validationFailure("review", [{
      code: hasErrorCode(error, "ENOENT") ? "review_input_changed" : "review_write_failed",
    }]);
  } finally {
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
    await lock.close().catch(() => undefined);
    await unlink(lockPath).catch(() => undefined);
  }
}
