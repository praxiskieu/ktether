import { expect, type Page } from "@playwright/test";
import type { ApprovedQuestion } from "@quiz/core";
import { test, topic } from "./quiz-fixture.mjs";

test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

function navigation(page: Page) {
  return page.getByRole("navigation", { name: "Question navigation" });
}

function resultReview(page: Page) {
  return page.getByRole("dialog", { name: "Review questions" });
}

async function expectFullExamShell(page: Page) {
  const size = await page.locator(".learner-shell.exam-screen").evaluate((shell) => {
    const { width, height } = shell.getBoundingClientRect();
    return { width, height, availableWidth: document.documentElement.clientWidth, viewportHeight: window.innerHeight };
  });
  expect(size.width).toBe(size.availableWidth);
  expect(size.height).toBeGreaterThanOrEqual(size.viewportHeight);
}

async function correctAnswer(page: Page, question: ApprovedQuestion) {
  for (const { text } of question.choices.filter(({ id }) => question.correctChoiceIds.includes(id))) {
    await page.getByRole(question.type === "single_answer" ? "radio" : "checkbox", { name: text, exact: true }).check();
  }
}

test("keeps Exam answers and flags until final submission", async ({ page, learner }, info) => {
  const { quiz, url } = learner;
  await page.goto(url);
  await page.getByRole("button", { name: `Exam for ${quiz.quiz.title}` }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.locator(".question-id")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit answer" })).toHaveCount(0);
  const home = page.getByRole("button", { name: "Home", exact: true });
  await home.click();
  const leave = page.getByRole("dialog", { name: "Leave this attempt?" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Keep answering" }).click();
  await expect(home).toBeFocused();
  const navigator = page.locator(".exam-navigator");
  if (info.project.name === "narrow") {
    await expect(navigator).not.toHaveAttribute("open", "");
    await navigator.locator("summary").click();
  }
  await correctAnswer(page, quiz.questions[0]);
  await page.getByRole("button", { name: "Flag question" }).click();
  await expect(navigator.getByRole("button", { name: "Question 1, answered, flagged" })).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".answer-feedback")).toHaveCount(0);
  await navigator.getByRole("button", { name: "Question 2, unanswered" }).click();
  const reviewTrigger = navigation(page).getByRole("button", { name: "Review and submit" });
  await reviewTrigger.click();
  const submission = page.getByRole("dialog", { name: "Review your exam" });
  await expect(submission).toContainText("1 question unanswered.");
  await expect(submission.getByRole("button", { name: "Question 1 · Flagged" })).toBeVisible();
  await expect(submission.getByRole("button", { name: "Question 2 · Unanswered" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reviewTrigger).toBeFocused();
  await reviewTrigger.click();
  await submission.getByRole("button", { name: "Question 1 · Flagged" }).click();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  await navigator.getByRole("button", { name: "Review and submit" }).click();
  await submission.getByRole("button", { name: "Submit exam" }).click();
  await expect(page.getByRole("heading", { name: "Exam results" })).toBeFocused();
  await expect(page.locator(".exam-score-ring")).toHaveText("50%");
  await expect(page.getByRole("heading", { name: "Exam results" })).toHaveAccessibleDescription(/1 of 2 correct/);
  await expect(page.getByText("Did not pass")).toBeVisible();
  await expect(page.getByText("Skipped", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "See details" }).click();
  await resultReview(page).getByRole("button", { name: quiz.questions[0].prompt, exact: true }).click();
  await expect(page.locator(".question-id")).toHaveText(quiz.questions[0].id);
  const questionReview = page.getByRole("navigation", { name: "Result review navigation" });
  expect(await questionReview.getByRole("button").allTextContents()).toEqual(["Previous question", "Back to results", "Next question"]);
  await expect(questionReview.getByRole("button", { name: "Previous question" })).toBeDisabled();
  await questionReview.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByRole("heading", { name: "Skipped", exact: true })).toBeVisible();
  const correct = page.locator(".answer-row.answer-correct input");
  await expect(correct).toHaveCount(quiz.questions[1].correctChoiceIds.length);
  await expect(correct.first()).toHaveAccessibleDescription("Correct choice.");
  await expect(page.getByText("Correct answer", { exact: true })).toHaveCount(0);
  await expect(questionReview.getByRole("button", { name: "Next question" })).toBeDisabled();
  await questionReview.getByRole("button", { name: "Back to results" }).click();
  await expect(resultReview(page).getByRole("button", { name: quiz.questions[1].prompt, exact: true })).toBeFocused();
});

test("sets proportional length and passes an 80% custom Exam", async ({ page, learner }, info) => {
  const { quiz, url } = learner;
  const other = topic(quiz, "deployment", "Deployment drills", 75);
  const multiple = other.questions[1];
  multiple.choices.push({ id: "d", text: "Use the incident notes for the failure record" });
  multiple.correctChoiceIds.push("d");
  await learner.publish(other);
  await page.goto(url);
  await page.getByRole("button", { name: "Start exam", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Custom exam" });
  const total = setup.getByRole("spinbutton", { name: "Total questions" });
  await expect(total).toHaveValue("50");
  await expect(setup.getByText("Time limit 35 min")).toBeVisible();
  await total.fill("75");
  await expect(setup.getByText("Time limit 52 min 30 sec")).toBeVisible();
  await total.fill("25");
  await expect(setup.getByText("Time limit 17 min 30 sec")).toBeVisible();
  await total.fill("5");
  await setup.getByRole("checkbox", { name: other.quiz.title }).check();
  await setup.getByRole("checkbox", { name: quiz.quiz.title }).check();
  await setup.getByRole("spinbutton", { name: `Percentage for ${other.quiz.title}` }).fill("60");
  await expect(setup.getByRole("spinbutton", { name: `Percentage for ${quiz.quiz.title}` })).toHaveValue("40");
  await setup.getByRole("button", { name: "Begin exam" }).click();
  await expect(page.getByText("Question 1 of 5")).toBeVisible();
  await expectFullExamShell(page);
  await page.screenshot({ path: info.outputPath("exam-question.png"), fullPage: true });
  for (const question of [...other.questions.slice(0, 3), quiz.questions[0]]) {
    if (question === multiple) {
      await expect(page.getByRole("group", { name: question.prompt, exact: true })).toHaveAccessibleDescription("Choose three answers.");
    }
    await correctAnswer(page, question);
    await navigation(page).getByRole("button", { name: "Next question" }).click();
  }
  await navigation(page).getByRole("button", { name: "Review and submit" }).click();
  await page.getByRole("dialog", { name: "Review your exam" }).getByRole("button", { name: "Submit exam" }).click();
  await expect(page.locator(".exam-score-ring")).toHaveText("80%");
  await expect(page.getByRole("heading", { name: "Exam results" })).toHaveAccessibleDescription(/4 of 5 correct/);
  await expect(page.getByText("Passed", { exact: true })).toBeVisible();
  await expectFullExamShell(page);
  await page.screenshot({ path: info.outputPath("exam-results.png"), fullPage: true });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Question 1 of 5")).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("locks a timed-out 50-question Exam and scrolls the results review dialog", async ({ page, learner }, info) => {
  const large = topic(learner.quiz, "deployment", "Deployment drills", 52);
  await learner.publish(large);
  await page.clock.install();
  await page.goto(learner.url);
  await page.getByRole("button", { name: `Exam for ${large.quiz.title}` }).click();
  await expect(page.getByText("Question 1 of 50")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/^(35:00|34:5\d)$/);
  await correctAnswer(page, large.questions[0]);

  await page.clock.fastForward(35 * 60 * 1000);
  const timeout = page.getByRole("dialog", { name: "Time is up" });
  await expect(timeout).toBeVisible();
  await timeout.getByRole("button", { name: "Review locked answers" }).click();
  await expect(page.getByRole("timer")).toHaveText("00:00");
  await expect(page.getByRole("radio").first()).toBeDisabled();
  await expect(page.getByRole("radio", { checked: true })).toBeDisabled();
  await page.locator(".exam-time-up").getByRole("button", { name: "Review and submit" }).click();
  await timeout.getByRole("button", { name: "Submit exam" }).click();

  const trigger = page.getByRole("button", { name: "See details" });
  await trigger.click();
  const review = resultReview(page);
  const region = review.getByRole("region", { name: "Review questions" });
  await expect(review.getByRole("row")).toHaveCount(51);
  await expect(review.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(region).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => region.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  const headerTop = await region.evaluate((element) => element.getBoundingClientRect().top);
  expect(await review.getByRole("columnheader", { name: "Result" }).evaluate((element) => element.getBoundingClientRect().top))
    .toBeCloseTo(headerTop, 0);
  await page.screenshot({ path: info.outputPath("exam-review.png") });
  await review.getByRole("button", { name: "Close" }).click();
  await expect(trigger).toBeFocused();
});
