import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { expect, test as base } from "@playwright/test";
import type { PublishedQuizPackage } from "@quiz/core";
import { availablePort } from "./quiz-fixture.mjs";

const demo = fileURLToPath(new URL("../../examples/retry-runbook/demo.mjs", import.meta.url));

const test = base.extend<{ demoUrl: string }>({
  demoUrl: async ({ browserName }, use) => {
    const port = await availablePort();
    const url = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, [demo, "--port", String(port)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stopped = once(child, "close");
    let output = "";
    let errors = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { errors += chunk; });
    try {
      await Promise.race([
        expect.poll(() => output.includes(`Quiz server listening at ${url}`), { timeout: 10_000 }).toBe(true),
        stopped.then(([code]) => { throw new Error(`Synthetic demo exited during ${browserName} startup (${code}). ${errors}`); }),
      ]);
      await use(url);
    } finally {
      child.kill("SIGINT");
      await stopped;
    }
  },
});

const topics = [
  { team: "Technical", quizId: "retry-quiz", desktop: "A1", narrow: "A2" },
  { team: "Sales", quizId: "deployment-rollback", desktop: "B2", narrow: "B1" },
  { team: "Training", quizId: "incident-handoff", desktop: "C1", narrow: "C2" },
];

for (const { team, quizId, desktop, narrow } of topics) {
  test(`synthetic pilot rehearsal for ${team} (${desktop} desktop, ${narrow} narrow)`, async ({ demoUrl, page }, info) => {
    const response = await page.request.get(`${demoUrl}/api/v1/quizzes/${quizId}`);
    expect(response.ok()).toBe(true);
    const quiz: PublishedQuizPackage = await response.json();
    expect(quiz.questions.map(({ type }) => type)).toEqual(["single_answer", "multiple_answer"]);
    info.annotations.push({ type: "Synthetic rehearsal slot", description: info.project.name === "narrow" ? narrow : desktop });

    await page.goto(demoUrl);
    await expect(page.getByRole("heading", { name: "Practice quizzes" })).toBeVisible();
    await page.getByRole("button", { name: `Practice ${quiz.quiz.title}` }).click();
    for (const [index, question] of quiz.questions.entries()) {
      if (index > 0) await page.getByRole("button", { name: "Next question" }).click();
      for (const { text } of question.choices.filter(({ id }) => question.correctChoiceIds.includes(id))) {
        await page.getByRole(question.type === "single_answer" ? "radio" : "checkbox", { name: text, exact: true }).check();
      }
      await page.getByRole("button", { name: "Submit answer" }).click();
      await expect(page.getByRole("heading", { name: "Correct", exact: true })).toBeVisible();
    }

    await page.getByRole("button", { name: "View summary" }).click();
    await expect(page.getByRole("heading", { name: "Practice summary" })).toBeVisible();
    await expect(page.getByText("2/2 questions correct")).toBeVisible();
    await page.getByRole("button", { name: "Show questions" }).click();

    const question = quiz.questions[0];
    const reference = question.sourceRefs[0];
    const source = quiz.sourceFiles.find(({ id }) => id === reference.sourceFileId);
    if (!source) throw new Error("Expected a synthetic source reference.");
    await page.getByRole("dialog", { name: "Review questions" }).getByRole("button", { name: question.prompt, exact: true }).click();
    const result = page.locator(".result-evidence");
    await result.locator("summary").click();
    await expect(result.getByText(source.path, { exact: false })).toBeVisible();
    const location = reference.heading ? `Heading: ${reference.heading}`
      : reference.lineStart === reference.lineEnd ? `Line ${reference.lineStart}`
        : `Lines ${reference.lineStart}–${reference.lineEnd}`;
    await expect(result.getByText(location, { exact: true })).toBeVisible();
    await expect(result.getByText("Freshness unchecked.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(page.viewportSize()!.width);
  });
}
