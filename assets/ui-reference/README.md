# Ktether UI reference

Open the [interactive prototype](prototype.html) to try practice across topics, or browse the [reference gallery](index.html). Both open directly from this checkout. They load the learner app’s local stylesheet and use the three synthetic topics from the [current demo](../demo/README.md).

## Visual references

| Screen | Reference | Current demo |
| --- | --- | --- |
| Home | [Desktop Home](01-catalogue.svg) | [Catalogue](../demo/catalogue.png) |
| Practice starts | [Custom practice drawing](05-custom-practice.svg), [interactive custom setup](prototype.html#custom), and [immediate all-topic start](prototype.html#all) | |
| Question | [Desktop question](02-question.svg) and [mobile question](04-mobile-question.svg) | [Multiple-answer question](../demo/question.png) |
| Results | [Desktop results drawing](03-results.svg) | [Score and expanded evidence](../demo/results-evidence.png) |

The learner app and the interactive reference share the practice controls and stylesheet. The demo recordings and screenshots show the earlier single-topic start flow. The reference SVGs are editable compositions, and the prototype demonstrates interactive behavior with static synthetic data.

## Design decisions

The original reference used straightforward topic browsing as a design cue. The current learner stylesheet now supplies the reference’s typography, spacing, and controls. [Original browsing reference](https://www.examprepper.co/)

## Interaction rules

- **Practice all topics** starts immediately with up to 50 questions. Distribute questions as evenly as the topics' available counts allow, assigning extra questions in catalogue order. If there are more than 50 topics, use the first 50. Present the questions in catalogue order.
- **Practice** on a topic row starts immediately with up to 50 of that topic's available questions. Both immediate starts use fewer questions when the catalogue or topic has fewer than 50.
- **Custom practice** opens the only setup dialog. Enter a total, select topics, and enter a whole percentage for each. Changing the topic selection splits 100% as evenly as possible. With two topics, editing either share gives the other topic the remainder.
- **Question allocation** requires exactly 100% across the selected topics. For a 50-question session, shares of 30% and 70% allocate 15 and 35 questions when the catalogue has enough. If a share yields a fraction, allocate whole questions first, then give the remaining questions to the largest fractions with ties resolved in catalogue order. **Start practice** is available when every selected topic receives at least one question and has enough questions for its allocation.
- **Questions** show progress against the session length. A mixed session identifies the topic on each question. Single-answer questions use radio buttons and multiple-answer questions use checkboxes. Answers stay selected when navigating back and forth. Confirming submission counts unanswered questions as incorrect. Cancelling submission preserves all selections. Leaving an attempt with answers also requires confirmation.
- **Results** show exact-set scores, selected and correct answers, explanations, and evidence per question. Incorrect answers open automatically. A retake uses the same question set with fresh selections.
- **Source evidence** uses the demo’s synthetic files and locations. The reference abbreviates version fingerprints and shows paths relative to the synthetic workspace. Evidence stays text and its freshness is unchecked.

## Responsive and accessible behavior

Use the demo’s 64 px header, 1000 px page container, 900 px question and results container, and 44 px actions. At 600 px and below, the page has 20 px gutters, the Home practice actions stack, and the popup keeps counts and shares aligned with their topics. Results use two answer columns at desktop widths and one column on narrow screens.

Use semantic headings and lists, labelled native controls, visible focus, and text for correctness. Focus moves to the question on navigation and to the results heading on submission. Dialogs retain keyboard focus and return it to the triggering control when cancelled. The footer screen selector is for design review.

## Scope

The reference uses static fixtures, in-memory selections, and local assets. The shipped learner scores published packages with the shared core module. See the [MVP delivery plan](../../docs/MVP_DELIVERY_PLAN.md) and [learner acceptance tests](../../docs/TEST_PLAN.md).

## Verification

Chromium exercises the immediate starts, the custom setup dialog, total-first allocation, percentage validation, keyboard focus and cancellation, and question counts at desktop and narrow widths.
