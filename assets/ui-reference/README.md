# Ktether UI reference

Open the [interactive prototype](prototype.html) to try practice across topics, or browse the [reference gallery](index.html). Both open directly from this checkout. They load the learner app’s local stylesheet and use the three synthetic topics from the [current demo](../demo/README.md).

## Visual references

| Screen | Reference | Current demo |
| --- | --- | --- |
| Home | [Desktop Home](01-catalogue.svg) | [Catalogue](../demo/catalogue.png) |
| Practice starts | [Custom practice drawing](05-custom-practice.svg), [interactive custom setup](prototype.html#custom), and [immediate all-topic start](prototype.html#all) | |
| Question | [Desktop answer feedback](02-question.svg), [mobile question](04-mobile-question.svg), and interactive [correct](prototype.html#correct) and [incorrect](prototype.html#feedback) feedback | [Multiple-answer question](../demo/question.png) |
| Practice summary | [Desktop summary](03-results.svg) and [interactive summary](prototype.html#summary) | [Score and expanded evidence](../demo/results-evidence.png) |

The learner app and the interactive reference share the base stylesheet. The demo recordings and screenshots show the shipped learner flow. The reference SVGs are editable compositions, and the prototype demonstrates per-question feedback and summary review with static synthetic data.

## Design decisions

The original reference used straightforward topic browsing as a design cue. The current learner stylesheet now supplies the reference’s typography, spacing, and controls. [Original browsing reference](https://www.examprepper.co/)

## Interaction rules

- **Practice all topics** starts immediately with up to 50 questions. Distribute questions as evenly as the topics' available counts allow, assigning extra questions in catalogue order. If there are more than 50 topics, use the first 50. Present the questions in catalogue order.
- **Practice** on a topic row starts immediately with up to 50 of that topic's available questions. Both immediate starts use fewer questions when the catalogue or topic has fewer than 50.
- **Custom practice** opens the only setup dialog. Enter a total, select topics, and enter a whole percentage for each. Changing the topic selection splits 100% as evenly as possible. With two topics, editing either share gives the other topic the remainder.
- **Question allocation** requires exactly 100% across the selected topics. For a 50-question session, shares of 30% and 70% allocate 15 and 35 questions when the catalogue has enough. If a share yields a fraction, allocate whole questions first, then give the remaining questions to the largest fractions with ties resolved in catalogue order. **Start practice** is available when every selected topic receives at least one question and has enough questions for its allocation.
- **Questions** show the current position and the number of submitted answers. A mixed session identifies each question’s topic. Single-answer questions use radio buttons and multiple-answer questions use checkboxes. **Submit answer** becomes available after a selection. It locks the response, highlights the correct choices in green and any selected incorrect choices in red, and shows the explanation for either outcome. Multiple-answer questions require an exact match. **Skip question** moves on without scoring the selection. Use **Previous** to return to a skipped question and submit it. Leaving practice after making selections requires confirmation.
- **Practice summary** opens directly from **View summary** on the last question, including when the final answer is unsubmitted. The score divides the number of correct answers by the total practice questions, for example `30/50`. Select **Show questions** to expand the review table or **Hide questions** to collapse it. The table marks submitted answers **Correct** in green or **Incorrect** in red, and labels unsubmitted questions **Skipped**. Select any question to see its explanation and the correct choices in a read-only view. **Back to summary** keeps the table open and returns focus to that question. A retake uses the same questions with fresh selections.
- **Source evidence** uses the demo’s synthetic files and locations. The reference abbreviates version fingerprints and shows paths relative to the synthetic workspace. Evidence stays text and its freshness is unchecked.

## Responsive and accessible behavior

Use the demo’s 64 px header, 1000 px page container, 900 px question and summary container, and 44 px actions. At 600 px and below, the page has 20 px gutters, navigation wraps, and long question prompts wrap inside the summary table.

Use semantic headings and table headers, labelled native controls, visible focus, and text for correctness. Focus moves to the question on navigation, the feedback on answer submission, and the summary heading on completion. Returning from a review restores focus to the chosen question in the table. Dialogs retain keyboard focus and return it to the triggering control when cancelled. The footer screen selector is for design review.

## Scope

The reference uses static fixtures, in-memory selections, and local assets. The shipped learner scores published packages with the shared core module. See the [MVP delivery plan](../../docs/MVP_DELIVERY_PLAN.md) and [learner acceptance tests](../../docs/TEST_PLAN.md).

## Verification

Chromium exercises answer submission and feedback, skipping, summary scoring and review, and retaking on desktop and narrow screens. The practice setup still uses the total-first allocation and requires 100% across selected topics.
