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
  return page.getByRole("button", { name: `Practice ${quiz.quiz.title}` }).click();
}

function reviewQuestions(page: Page) {
  return page.getByRole("region", { name: "Review questions" });
}

function submitAnswer(page: Page) {
  return page.getByRole("button", { name: "Submit answer", exact: true }).click();
}

async function capture(page: Page, info: TestInfo, name: string) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
}

test("completes, reviews and retakes Practice", async ({ page, learner }, info) => {
  const { url, quiz } = learner;
  const [single, multiple] = quiz.questions;
  const requests: string[] = [];
  page.on("request", (request) => requests.push(`${request.method()} ${new URL(request.url()).pathname}`));

  await page.goto(url);
  await expect(page).toHaveTitle("Ktether - KnowledgeTether");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const label of ["Home", "Start exam"]) {
    await expect(nav.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  const practiceMenu = nav.locator(".practice-menu > summary");
  await practiceMenu.press("Enter");
  await expect(nav.getByRole("button", { name: "Practice all topics" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Custom practice" })).toBeVisible();
  await practiceMenu.press("Escape");
  await expect(practiceMenu).toBeFocused();
  await expect(nav.getByRole("button", { name: "Custom practice" })).toHaveCount(0);
  const row = page.getByRole("listitem");
  for (const text of [quiz.quiz.title, quiz.topic.learningGoal, "2 questions", "Reviewed"]) {
    await expect(row).toContainText(text);
  }
  const search = page.getByRole("searchbox");
  await search.fill("no matching quiz topic");
  await expect(page.getByRole("heading", { name: "No topics match your search." })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  for (const term of [quiz.topic.product, quiz.topic.audience]) {
    await search.fill(term);
    await expect(row).toContainText(quiz.quiz.title);
  }
  await search.clear();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  expect(await page.locator("main").evaluate((main) => getComputedStyle(main).paddingLeft))
    .toBe(info.project.name === "narrow" ? "16px" : "24px");
  if (info.project.name === "desktop") {
    for (const [width, gutter] of [[600, "16px"], [601, "24px"]] as const) {
      await page.setViewportSize({ width, height: 1024 });
      expect(await page.locator("main").evaluate((main) => getComputedStyle(main).paddingLeft)).toBe(gutter);
    }
    await page.setViewportSize({ width: 1440, height: 1024 });
  }
  await capture(page, info, "catalogue");

  await start(page, quiz);
  await expect(page.getByRole("group", { name: single.prompt, exact: true })).toHaveAccessibleDescription("Choose one answer.");
  await expect(page.getByText(`ID: ${single.id}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Submit answer" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next question" })).toHaveCount(0);
  await choice(page, single, single.correctChoiceIds[0]).check();
  await expect(page.getByText(single.explanation, { exact: false })).toHaveCount(0);
  await submitAnswer(page);
  await expect(page.getByRole("heading", { name: "Correct", exact: true })).toBeFocused();
  await expect(page.getByRole("radio").first()).toBeDisabled();
  await page.getByRole("button", { name: "Next question" }).click();

  await expect(page.getByRole("group", { name: multiple.prompt, exact: true })).toHaveAccessibleDescription("Choose two answers.");
  for (const id of [...multiple.correctChoiceIds].reverse()) await choice(page, multiple, id).check();
  await expect(choice(page, multiple, multiple.correctChoiceIds[0]).locator(".."))
    .toHaveCSS("background-color", "rgb(232, 242, 255)");
  await capture(page, info, "practice-question");
  await submitAnswer(page);
  await expect(page.getByText(multiple.explanation, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "View summary" }).click();
  await expect(page.getByRole("heading", { name: "Practice summary" })).toBeFocused();
  await expect(page.getByText("2/2 questions correct")).toBeVisible();
  const review = reviewQuestions(page);
  await expect(review.getByRole("table", { name: "Review questions" })).toBeVisible();
  await expect(review.getByText(single.explanation, { exact: false })).toHaveCount(0);
  await capture(page, info, "practice-summary");

  const footer = page.getByRole("contentinfo");
  const measureFooterTop = () => footer.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const footerTop = await measureFooterTop();
  const show = page.getByRole("button", { name: "Show details" });
  await show.click();
  await expect(review.getByText(single.explanation, { exact: false })).toBeVisible();
  expect(await measureFooterTop()).toBeCloseTo(footerTop);
  await review.getByRole("button", { name: single.prompt, exact: true }).click();
  await page.locator(".result-evidence summary").press("Enter");
  await expect(page.getByText(quiz.sourceFiles[0].path, { exact: false })).toBeVisible();
  await expect(page.getByText("Freshness unchecked.", { exact: false })).toBeVisible();
  await capture(page, info, "practice-evidence");
  const reviewNavigation = page.getByRole("navigation", { name: "Result review navigation" });
  const previous = reviewNavigation.getByRole("button", { name: "Previous question" });
  const next = reviewNavigation.getByRole("button", { name: "Next question" });
  expect(await reviewNavigation.getByRole("button").allTextContents()).toEqual(["Previous question", "Back to summary", "Next question"]);
  await expect(page.locator(".answer-feedback + .result-review-navigation")).toBeVisible();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(page.getByText(multiple.explanation, { exact: false })).toBeVisible();
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(page.getByText(single.explanation, { exact: false })).toBeVisible();
  await next.click();
  await reviewNavigation.getByRole("button", { name: "Back to summary" }).click();
  await expect(review.getByRole("button", { name: multiple.prompt, exact: true })).toBeFocused();
  const minimize = page.getByRole("button", { name: "Show minimal" });
  await expect(minimize).toBeVisible();
  await minimize.click();
  await expect(review.getByText(multiple.explanation, { exact: false })).toHaveCount(0);

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  const detailPath = `${cataloguePath}/${quiz.quiz.id}`;
  expect(requests.filter((item) => item === `GET ${detailPath}`)).toHaveLength(1);
  for (const request of requests) {
    const [method, path] = request.split(" ");
    expect(method).toBe("GET");
    expect(path === "/" || path === "/favicon.ico" || path.startsWith("/assets/")
      || path === cataloguePath || path === detailPath).toBe(true);
  }
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

for (const selection of ["partial", "extra"] as const) {
  test(`scores ${selection} multiple-answer responses as incorrect in Practice`, async ({ page, learner }) => {
    const { quiz, url } = learner;
    const [single, multiple] = quiz.questions;
    await page.goto(url);
    await start(page, quiz);
    await choice(page, single, single.correctChoiceIds[0]).check();
    await submitAnswer(page);
    await page.getByRole("button", { name: "Next question" }).click();
    const ids = selection === "extra" ? multiple.choices.map(({ id }) => id) : [multiple.correctChoiceIds[0]];
    for (const id of ids) await choice(page, multiple, id).check();
    await submitAnswer(page);
    await expect(page.getByRole("heading", { name: "Incorrect", exact: true })).toBeFocused();
    await expect(page.locator(".answer-row.answer-correct")).toHaveCount(multiple.correctChoiceIds.length);
    await expect(choice(page, multiple, multiple.correctChoiceIds[0])).toHaveAccessibleDescription("Correct choice.");
    await expect(page.getByText("Correct answer", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Your answer · Incorrect", { exact: true })).toHaveCount(0);
    if (selection === "extra") {
      const wrong = page.locator(".answer-row.answer-incorrect input");
      await expect(wrong).toBeChecked();
      await expect(wrong).toHaveAccessibleDescription("Incorrect choice.");
    }
    await page.getByRole("button", { name: "View summary" }).click();
    await expect(page.getByText("1/2 questions correct")).toBeVisible();
    await expect(reviewQuestions(page).getByRole("row").filter({ hasText: multiple.prompt })).toContainText("Incorrect");
  });
}

test("keeps the loaded version after a new publication", async ({ page, learner }) => {
  const { quiz, url } = learner;
  const [single, multiple] = quiz.questions;
  await page.goto(url);
  await start(page, quiz);
  await choice(page, single, single.correctChoiceIds[0]).check();
  await submitAnswer(page);
  const updated = structuredClone(quiz);
  updated.quiz.contentVersion = "2";
  updated.questions[1].explanation = "Newly reviewed evidence explanation.";
  await learner.publish(updated);
  for (const version of [quiz, updated]) {
    if (version === updated) {
      await page.getByRole("button", { name: "Home", exact: true }).click();
      await start(page, updated);
      await choice(page, single, single.correctChoiceIds[0]).check();
      await submitAnswer(page);
    }
    await page.getByRole("button", { name: "Next question" }).click();
    for (const id of multiple.correctChoiceIds) await choice(page, multiple, id).check();
    await submitAnswer(page);
    await expect(page.getByText(version.questions[1].explanation, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "View summary" }).click();
    await expect(page.getByText(`Version ${version.quiz.contentVersion}`, { exact: false })).toBeVisible();
  }
});

test("confirms leaving an answered Practice attempt from the Ktether home button", async ({ page, learner }) => {
  const { quiz, url } = learner;
  const [single, multiple] = quiz.questions;
  await page.goto(url);
  await start(page, quiz);
  await choice(page, single, single.correctChoiceIds[0]).check();
  await submitAnswer(page);
  await page.getByRole("button", { name: "Next question" }).click();
  await choice(page, multiple, multiple.correctChoiceIds[0]).check();
  const home = page.getByRole("button", { name: "Ktether home", exact: true });
  const leave = page.getByRole("dialog", { name: "Leave this attempt?" });
  await home.click();
  await leave.getByRole("button", { name: "Keep answering" }).click();
  await expect(home).toBeFocused();
  await expect(choice(page, multiple, multiple.correctChoiceIds[0])).toBeChecked();
  await home.press("Enter");
  await leave.getByRole("button", { name: "Leave quiz" }).click();
  await expect(page.getByRole("heading", { name: "Practice what matters", exact: true })).toBeVisible();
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
  await expect(page.getByRole("alert")).toHaveText("Could not load the quiz catalogue");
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

  await page.locator(".answer-fieldset input").first().check();
  await submitAnswer(page);
  await page.getByRole("button", { name: "Next question" }).click();
  await page.locator(".answer-fieldset input").first().check();
  await submitAnswer(page);
  await page.getByRole("button", { name: "View summary" }).click();
  await expect(page.getByRole("heading", { name: "Practice summary" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();

  await page.getByRole("button", { name: "Home", exact: true }).click();
  const away = `${file}.withdrawn`;
  await rename(file, away);
  await start(page, quiz);
  await expect(page.getByRole("alert")).toHaveText("A selected quiz is no longer available.");
  await capture(page, info, "detail-missing");
  await page.getByRole("button", { name: "Return to quiz list" }).click();
  await expect(page.getByRole("heading", { name: "No quizzes available" })).toBeVisible();
  await capture(page, info, "catalogue-empty");
  await rename(away, file);
  await page.getByRole("button", { name: "Reload catalogue" }).click();
  await expect(page.getByRole("button", { name: `Practice ${quiz.quiz.title}` })).toBeVisible();
});
