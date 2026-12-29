import { expect, type Locator } from "@playwright/test";
import { test, topic } from "./quiz-fixture.mjs";

function row(dialog: Locator, title: string) {
  return dialog.getByRole("row").filter({ hasText: title });
}

test("practices every topic in catalogue order with independent answers and evidence", async ({ page, learner }) => {
  const { quiz, url } = learner;
  const other = topic(quiz, "deployment", "Deployment drills", 3);
  await learner.publish(other);
  await page.goto(url);

  await page.locator(".practice-menu > summary").press("Enter");
  const trigger = page.getByRole("button", { name: "Practice all topics" });
  await expect(trigger).toBeEnabled();
  await trigger.press("Enter");

  const next = page.getByRole("button", { name: "Next question", exact: true });
  const answer = other.questions[0].choices.find(({ id }) => id === other.questions[0].correctChoiceIds[0]);
  if (!answer) throw new Error("Expected the correct synthetic choice.");
  const radio = page.getByRole("radio", { name: answer.text, exact: true });
  await expect(page.getByText("Question 1 of 5")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(other.questions[0].prompt)).toBeVisible();
  await radio.check();
  const submit = page.getByRole("button", { name: "Submit answer", exact: true });
  await submit.click();
  await next.click();
  for (let position = 2; position <= 3; position++) {
    await page.locator(".answer-fieldset input").first().check();
    await submit.click();
    await next.click();
  }
  await expect(page.getByText("Question 4 of 5")).toBeVisible();
  await expect(page.getByText(quiz.questions[0].prompt)).toBeVisible();
  await expect(radio).not.toBeChecked();
  await radio.check();
  await submit.click();
  await next.click();
  await page.locator(".answer-fieldset input").first().check();
  await submit.click();
  await page.getByRole("button", { name: "View summary" }).click();
  await expect(page.getByRole("heading", { name: "Practice summary" })).toBeVisible();
  const review = page.getByRole("region", { name: "Review questions" });
  for (const version of [quiz, other]) {
    await review.getByRole("button", { name: version.questions[0].prompt, exact: true }).click();
    await page.locator(".result-evidence summary").click();
    await expect(page.getByText(version.sourceFiles[0].path, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Back to summary" }).click();
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(other.questions[0].prompt)).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("quick practice caps sessions at 50 and redistributes unused places across topics", async ({ page, learner }) => {
  const small = topic(learner.quiz, "deployment", "Deployment drills", 20);
  const large = topic(learner.quiz, "handoff", "Incident handoff", 52);
  await learner.publish(small);
  await learner.publish(large);
  await page.goto(learner.url);

  await page.locator(".practice-menu > summary").click();
  await page.getByRole("button", { name: "Practice all topics" }).click();
  await expect(page.getByText("Question 1 of 50")).toBeVisible();
  await expect(page.getByText(small.questions[0].prompt, { exact: true })).toBeVisible();
  const next = page.getByRole("button", { name: "Next question", exact: true });
  async function advance() {
    await page.locator(".answer-fieldset input").first().check();
    await page.getByRole("button", { name: "Submit answer", exact: true }).click();
    await next.click();
  }
  for (let position = 1; position < 21; position++) await advance();
  await expect(page.getByText(large.questions[0].prompt, { exact: true })).toBeVisible();
  for (let position = 21; position < 49; position++) await advance();
  await expect(page.getByText("Question 49 of 50")).toBeVisible();
  await expect(page.getByText(learner.quiz.questions[0].prompt, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.getByRole("dialog", { name: "Leave this attempt?" }).getByRole("button", { name: "Leave quiz" }).click();
  await page.getByRole("button", { name: `Practice ${large.quiz.title}` }).click();
  await expect(page.getByText("Question 1 of 50")).toBeVisible();
  await expect(page.getByRole("heading", { name: large.quiz.title })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("allocates a custom total by percentage and validates topic capacity", async ({ page, learner }, info) => {
  const small = topic(learner.quiz, "deployment", "Deployment drills", 20);
  const large = topic(learner.quiz, "handoff", "Incident handoff", 40);
  await learner.publish(small);
  await learner.publish(large);
  await page.goto(learner.url);

  const menu = page.locator(".practice-menu > summary");
  await menu.click();
  const launch = page.getByRole("button", { name: "Custom practice" });
  await launch.click();
  const setup = page.getByRole("dialog", { name: "Custom practice" });
  const total = setup.getByRole("spinbutton", { name: "Total questions" });
  const start = setup.getByRole("button", { name: "Start practice" });
  await expect(total).toBeFocused();
  await expect(start).toBeDisabled();
  await expect(setup.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(setup.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(total).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.press("Enter");
  await launch.press("Enter");
  await total.fill("50");
  await setup.getByRole("checkbox", { name: small.quiz.title }).check();
  await setup.getByRole("checkbox", { name: large.quiz.title }).check();
  const smallShare = setup.getByRole("spinbutton", { name: `Percentage for ${small.quiz.title}` });
  const largeShare = setup.getByRole("spinbutton", { name: `Percentage for ${large.quiz.title}` });
  await expect(smallShare).toHaveValue("50");
  await expect(setup.getByRole("status")).toContainText("has only 20 questions available");
  await smallShare.fill("30");
  await expect(largeShare).toHaveValue("70");
  await expect(row(setup, small.quiz.title).getByRole("cell").first()).toHaveText("15");
  await expect(row(setup, large.quiz.title).getByRole("cell").first()).toHaveText("35");
  await expect(setup.getByRole("status")).toHaveText("100% allocated · 50 questions planned");
  await expect(start).toBeEnabled();
  expect(await setup.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await setup.evaluate((element) => element.clientWidth));
  await page.screenshot({ path: info.outputPath("custom-practice.png") });

  await setup.getByRole("checkbox", { name: learner.quiz.quiz.title }).check();
  await total.fill("5");
  await expect(row(setup, small.quiz.title).getByRole("cell").first()).toHaveText("2");
  await expect(row(setup, large.quiz.title).getByRole("cell").first()).toHaveText("2");
  await expect(row(setup, learner.quiz.quiz.title).getByRole("cell").first()).toHaveText("1");
  await smallShare.fill("30");
  await expect(setup.getByRole("status")).toContainText("Topic percentages must add up to 100%.");
  await expect(start).toBeDisabled();
  await smallShare.fill("34");
  await total.fill("2");
  await expect(setup.getByRole("status")).toContainText("each selected topic gets at least one question");
  await expect(start).toBeDisabled();
  await total.fill("5");
  await start.click();
  await expect(page.getByText("Question 1 of 5")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Custom practice" })).toBeVisible();
});

test("reloads a changed catalogue before starting practice directly from a topic row", async ({ page, learner }) => {
  const { quiz, url } = learner;
  await page.goto(url);
  const launch = page.getByRole("button", { name: `Practice ${quiz.quiz.title}` });
  await expect(launch).toBeVisible();
  const updated = structuredClone(quiz);
  updated.quiz.contentVersion = "2";
  await learner.publish(updated);
  // The row-wide Practice target covers the visible topic title.
  await page.getByRole("heading", { name: quiz.quiz.title }).click({ force: true });
  await expect(page.getByRole("alert")).toHaveText("The catalogue changed while setting up this session.");
  await page.getByRole("button", { name: "Return to quiz list" }).click();
  await launch.click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
