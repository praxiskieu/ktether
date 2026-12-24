# Ktether UI reference

Open the [interactive prototype](prototype.html) to try practice across topics, or browse the [reference gallery](index.html). Both open directly from this checkout. They load the learner app’s local stylesheet and use the three synthetic topics from the [current demo](../demo/README.md).

## Visual references

| Screen | Reference | Current demo |
| --- | --- | --- |
| Home | [Desktop Home](01-catalogue.svg) | [Catalogue](../demo/catalogue.png) |
| Practice popups | [Custom practice drawing](05-custom-practice.svg), [interactive custom setup](prototype.html#custom), and [all topics summary](prototype.html#all) | |
| Question | [Desktop question](02-question.svg) and [mobile question](04-mobile-question.svg) | [Multiple-answer question](../demo/question.png) |
| Results | [Desktop results capture](03-results.png) and [editable drawing](03-results.svg) | [Score and expanded evidence](../demo/results-evidence.png) |

The shipped demo starts an individual quiz from each topic row. The reference adds the proposed practice actions to that familiar layout. Its SVGs are editable compositions, and the prototype demonstrates interactive behavior with static synthetic data.

## Design decisions

The original reference used straightforward topic browsing as a design cue. The current learner stylesheet now supplies the reference’s typography, spacing, and controls. [Original browsing reference](https://www.examprepper.co/)

## Interaction rules

- **Practice all topics** opens a popup showing all topics, their question counts, their share of the session, and the total. **Start practice** includes every available question in catalogue order.
- **Custom practice** starts with a total question count. Then select topics and enter a whole percentage for each. **Customize** preselects its topic. Changing the topic selection splits 100% as evenly as possible. With two topics, editing either share gives the other topic the remainder.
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

Chromium compared the reference with the running synthetic demo and exercised both practice popups, total-first allocation and percentage validation, keyboard focus and cancellation, and question counts at desktop and narrow widths.
