import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { publishApprovedPackage } from "@quiz/cli";
import type { DraftQuizDocument } from "@quiz/core";
import { expect, test } from "vitest";

const run = promisify(execFile);
const generator = fileURLToPath(new URL("../examples/pilot-teams/create-drafts.mjs", import.meta.url));

test("generates ten sourced questions of both types per demo team and blocks unreviewed export", async () => {
  const sandbox = await mkdtemp(join(await realpath(tmpdir()), "quiz-pilot-drafts-test-"));
  try {
    const { stdout, stderr } = await run(process.execPath, [generator], { env: { ...process.env, TMPDIR: sandbox } });
    expect(stderr).toBe("");
    const directory = stdout.trim();
    expect(await readdir(directory)).toEqual(["sales", "technical", "training"]);

    for (const team of ["sales", "technical", "training"]) {
      const workspace = join(directory, team);
      const [runId] = await readdir(join(workspace, "drafts"));
      const draft: DraftQuizDocument = JSON.parse(await readFile(join(workspace, "drafts", runId, "quiz.draft.json"), "utf8"));
      expect(draft.questions).toHaveLength(10);
      expect(draft.generationRun.id).toBe(runId);
      expect(new Set(draft.questions.map(({ type }) => type))).toEqual(new Set(["single_answer", "multiple_answer"]));
      for (const question of draft.questions) {
        expect(question.review).toEqual({ status: "draft" });
        expect(question.sourceRefs).toHaveLength(1);
        expect(question.evidenceGap).toBeUndefined();
      }
      for (const source of draft.sourceFiles) {
        const original = new URL(`../${source.path}`, import.meta.url);
        expect(await readFile(join(workspace, "sources", source.path))).toEqual(await readFile(original));
      }

      const input = join(workspace, "drafts", runId, "quiz.draft.json");
      const configPath = join(workspace, "quiz.config.json");
      const cli = fileURLToPath(new URL("../packages/cli/dist/cli.js", import.meta.url));
      await expect(run(process.execPath, [cli, "validate", "--stage", "draft", "--input", input, "--config", configPath]))
        .resolves.toEqual({ stdout: "[draft] Validation passed.\n", stderr: "" });
      await expect(publishApprovedPackage(draft, { configPath })).resolves.toMatchObject({
        ok: false, issues: [{ code: "export_no_approved_questions" }],
      });
      expect(await readdir(join(workspace, "published"))).toEqual([]);
    }
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});
