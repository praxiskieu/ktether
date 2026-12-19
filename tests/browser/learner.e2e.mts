import { rename } from "node:fs/promises";
import { expect, type Page, type TestInfo } from "@playwright/test";
import type { ApprovedQuestion, PublishedQuizPackage } from "@quiz/core";
import { test } from "./quiz-fixture.mjs";

const cataloguePath = "/api/v1/quizzes";

function choice(page: Page, question: ApprovedQuestion, id: string) {
  const option = question.choices.find((candidate) => candidate.id === id);
  if (!option) throw new Error("Expected a synthetic choice.");
  return page.getByRole(question.type === "single_answer" ? "radio" : "checkbox", {
    name: option.text,
    exact: true,
  });
}

function start(page: Page, quiz: PublishedQuizPackage) {
  return page.getByRole("button", { name: `Start quiz: ${quiz.quiz.title}` }).click();
}

async function openSubmission(page: Page) {
  await page.getByRole("navigation", { name: "Question navigation" }).getByRole("button", { name: "Submit quiz" }).click();
  const dialog = page.getByRole("dialog", { name: "Submit your quiz?" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function capture(page: Page, info: TestInfo, name: string) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
}

test("completes, reviews and retakes a mixed quiz", async ({ page, learner }, info) => {
  const { url, quiz } = learner;
  const [single, multiple] = quiz.questions;
  const requests: string[] = [];
  page.on("request", (request) => requests.push(`${request.method()} ${new URL(request.url()).pathname}`));

  await page.goto(url);
  await expect(page).toHaveTitle("Ktether - KnowledgeTether");
  await expect(page.getByRole("banner")).toHaveText("Ktether");
  const row = page.getByRole("listitem");
  for (const text of [quiz.quiz.title, quiz.topic.product, quiz.topic.audience, quiz.topic.learningGoal, "2 questions", "Reviewed"]) {
    await expect(row).toContainText(text);
  }
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByText("Reference screens:")).toHaveCount(0);
  expect(await page.locator("main").evaluate((main) => getComputedStyle(main).paddingLeft))
    .toBe(info.project.name === "narrow" ? "20px" : "24px");
  if (info.project.name === "desktop") {
    for (const [width, gutter] of [[600, "20px"], [601, "24px"]] as const) {
      await page.setViewportSize({ width, height: 1024 });
      expect(await page.locator("main").evaluate((main) => getComputedStyle(main).paddingLeft)).toBe(gutter);
    }
    await page.setViewportSize({ width: 1440, height: 1024 });
  }
  await capture(page, info, "catalogue");

  await start(page, quiz);
  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
  await choice(page, single, single.correctChoiceIds[0]).check();
  await page.getByRole("button", { name: "Next" }).click();
  const dialog = await openSubmission(page);
  await expect(dialog).toContainText("1 unanswered question will count as incorrect.");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Submit quiz" })).toBeFocused();
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(choice(page, single, single.correctChoiceIds[0])).toBeChecked();
  await page.getByRole("button", { name: "Next" }).click();

  for (const id of [...multiple.correctChoiceIds].reverse()) await choice(page, multiple, id).check();
  await expect(page.getByText("2 of 2 answered")).toBeVisible();
  await expect(choice(page, multiple, multiple.correctChoiceIds[0]).locator(".."))
    .toHaveCSS("background-color", "rgb(241, 245, 255)");
  await capture(page, info, "question");
  await (await openSubmission(page)).getByRole("button", { name: "Submit quiz" }).click();
  await expect(page.getByRole("heading", { name: "Quiz results" })).toBeFocused();
  await expect(page.getByText("2 of 2 questions correct")).toBeVisible();
  const detail = page.locator("details").filter({ hasText: multiple.prompt });
  await expect(detail).not.toHaveAttribute("open");
  await detail.locator("summary").press("Enter");
  await expect(detail.getByText(multiple.explanation)).toBeVisible();
  await expect(detail.getByText("Freshness unchecked.", { exact: false })).toBeVisible();
  const first = page.locator("details").filter({ hasText: single.prompt });
  await first.locator("summary").press("Enter");
  await expect(first.getByText(quiz.sourceFiles[0].path, { exact: false })).toBeVisible();
  await capture(page, info, "results");

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  await expect(page.getByText("0 of 2 answered")).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  const detailPath = `${cataloguePath}/${quiz.quiz.id}`;
  expect(requests.filter((item) => item === `GET ${detailPath}`)).toHaveLength(2);
  for (const request of requests) {
    const [method, path] = request.split(" ");
    expect(method).toBe("GET");
    expect(path === "/" || path === "/favicon.ico" || path.startsWith("/assets/")
      || path === cataloguePath || path === detailPath).toBe(true);
  }
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

for (const selection of ["partial", "extra", "blank"] as const) {
  test(`scores ${selection} multiple-answer responses as incorrect`, async ({ page, learner }) => {
    const { quiz, url } = learner;
    const [single, multiple] = quiz.questions;
    await page.goto(url);
    await start(page, quiz);
    await choice(page, single, single.correctChoiceIds[0]).check();
    await page.getByRole("button", { name: "Next" }).click();
    const ids = selection === "extra" ? multiple.choices.map(({ id }) => id)
      : selection === "partial" ? [multiple.correctChoiceIds[0]] : [];
    for (const id of ids) await choice(page, multiple, id).check();
    const dialog = await openSubmission(page);
    if (selection === "blank") await expect(dialog).toContainText("1 unanswered question will count as incorrect.");
    await dialog.getByRole("button", { name: "Submit quiz" }).click();
    const detail = page.locator("details").filter({ hasText: multiple.prompt });
    await expect(page.getByText("1 of 2 questions correct")).toBeVisible();
    await expect(detail).toHaveAttribute("open", "");
    await expect(detail.getByText("Incorrect", { exact: true })).toBeVisible();
    if (selection === "blank") await expect(detail.getByText("Not answered", { exact: true })).toBeVisible();
  });
}

test("keeps the loaded version after a new publication", async ({ page, learner }) => {
  const { quiz, url } = learner;
  const [single, multiple] = quiz.questions;
  await page.goto(url);
  await start(page, quiz);
  await choice(page, single, single.correctChoiceIds[0]).check();
  const updated = structuredClone(quiz);
  updated.quiz.contentVersion = "2";
  updated.questions[1].explanation = "Newly reviewed evidence explanation.";
  await learner.publish(updated);
  await page.getByRole("button", { name: "Next" }).click();
  await (await openSubmission(page)).getByRole("button", { name: "Submit quiz" }).click();
  await expect(page.getByText("Version 1", { exact: false })).toBeVisible();
  await expect(page.getByText(multiple.explanation)).toBeVisible();
  await expect(page.getByText(updated.questions[1].explanation)).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await choice(page, single, single.correctChoiceIds[0]).check();
  await page.getByRole("button", { name: "Next" }).click();
  await (await openSubmission(page)).getByRole("button", { name: "Submit quiz" }).click();
  await expect(page.getByText("Version 2", { exact: false })).toBeVisible();
  await expect(page.getByText(updated.questions[1].explanation)).toBeVisible();
});

test("confirms leaving an answered attempt", async ({ page, learner }) => {
  const { quiz, url } = learner;
  const [single, multiple] = quiz.questions;
  await page.goto(url);
  await start(page, quiz);
  await choice(page, single, single.correctChoiceIds[0]).check();
  await page.getByRole("button", { name: "Next" }).click();
  await choice(page, multiple, multiple.correctChoiceIds[0]).check();
  const back = page.getByRole("button", { name: "All quizzes" });
  const leave = page.getByRole("dialog", { name: "Leave this attempt?" });
  await back.click();
  await leave.getByRole("button", { name: "Keep answering" }).click();
  await expect(back).toBeFocused();
  await expect(choice(page, multiple, multiple.correctChoiceIds[0])).toBeChecked();
  await back.click();
  await leave.getByRole("button", { name: "Leave quiz" }).click();
  await start(page, quiz);
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("recovers using the real catalogue and detail endpoints", async ({ page, learner }, info) => {
  const { quiz, url, file } = learner;
  const detailPath = `${cataloguePath}/${quiz.quiz.id}`;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**${cataloguePath}`, async (route) => {
    await gate;
    await route.abort();
  }, { times: 1 });
  await page.goto(url);
  try {
    await expect(page.getByRole("status")).toHaveText("Loading quizzes…");
    await capture(page, info, "catalogue-loading");
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toHaveText("Could not load the quiz catalogue.");
  await capture(page, info, "catalogue-error");
  const catalogueResponse = page.waitForResponse((response) => new URL(response.url()).pathname === cataloguePath);
  await page.getByRole("button", { name: "Try again" }).click();
  expect((await catalogueResponse).status()).toBe(200);

  let releaseDetail: () => void = () => {};
  const detailGate = new Promise<void>((resolve) => { releaseDetail = resolve; });
  await page.route(`**${detailPath}`, async (route) => {
    await detailGate;
    await route.abort();
  }, { times: 1 });
  await start(page, quiz);
  try {
    await expect(page.getByRole("status")).toHaveText("Loading quiz…");
    await capture(page, info, "detail-loading");
  } finally {
    releaseDetail();
  }
  await expect(page.getByRole("alert")).toHaveText("Could not open the quiz.");
  await capture(page, info, "detail-error");
  const detailResponse = page.waitForResponse((response) => new URL(response.url()).pathname === detailPath);
  await page.getByRole("button", { name: "Try again" }).click();
  expect((await detailResponse).status()).toBe(200);
  await expect(page.getByText("Question 1 of 2")).toBeVisible();

  await page.getByRole("button", { name: "Next" }).click();
  await (await openSubmission(page)).getByRole("button", { name: "Submit quiz" }).click();
  await page.route(`**${detailPath}`, (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert")).toHaveText("Could not open the quiz.");
  await expect(page.getByText("0 of 2 questions correct")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();

  await page.getByRole("button", { name: "All quizzes" }).click();
  const away = `${file}.withdrawn`;
  await rename(file, away);
  await start(page, quiz);
  await expect(page.getByRole("alert")).toHaveText("This quiz is no longer available.");
  await capture(page, info, "detail-missing");
  await page.getByRole("button", { name: "Return to quiz list" }).click();
  await expect(page.getByText("No quizzes available.", { exact: false })).toBeVisible();
  await capture(page, info, "catalogue-empty");
  await rename(away, file);
  await page.getByRole("button", { name: "Reload catalogue" }).click();
  await expect(page.getByRole("button", { name: `Start quiz: ${quiz.quiz.title}` })).toBeVisible();
});
