# Ktether UI reference

Open the [interactive prototype](prototype.html) to try Practice or Exam across topics, or browse the [reference gallery](index.html). Both open directly from this checkout and use the three synthetic topics from the [demo](../demo/README.md).

## Visual references

| Screen | Interactive reference | Gallery |
| --- | --- | --- |
| Home | [Search the catalogue](prototype.html) | [Desktop Home](index.html#home) |
| Custom setup | [Practice](prototype.html#custom) and [Exam](prototype.html#exam-setup) | [Topic allocation](index.html#practice) |
| Practice question | [Try a question](prototype.html#multiple), [correct feedback](prototype.html#correct), and [incorrect feedback](prototype.html#feedback) | [Graded choices](index.html#practice-question) |
| Practice summary | [Review a completed practice](prototype.html#practice-summary) | [Summary](index.html#practice-summary) |
| Exam question | [50-question exam](prototype.html#workspace) | [Desktop](index.html#question) and [mobile](index.html#mobile) |
| Exam results | [Passing result](prototype.html#summary) and [result below the threshold](prototype.html#below-pass) | [Score and question review](index.html#results) |
| Catalogue states | [Loading](prototype.html#loading), [empty](prototype.html#empty), and [load error](prototype.html#error) | [Catalogue states](index.html#catalogue-states) |

The reference and the app use the same [learner theme](../../apps/web/src/learner-theme.css) for the light header, blue background, white cards, and circular Exam score. Blue marks reviewed topics, correct choices, complete allocations, and passing scores. Red marks incorrect choices and results below the passing threshold. The [gallery](index.html) links to SVG exports numbered in display order from 01 to 12. The 50-question reference preview repeats synthetic examples to demonstrate navigator density and result states.

## Design decisions

The exam workspace pairs an answer card with a numbered progress panel and a countdown that stays visible as you scroll. The review step brings unanswered and flagged questions together before submission. [Pearson VUE’s exam navigation guide](https://www.pearsonvue.com/content/dam/VUE/vue/en/documents/clients/cepi/onvue-remote-proctoring.pdf) · [Moodle’s quiz workflow](https://docs.moodle.org/501/en/Quiz_tips_and_tricks)

Practice uses a single-question layout designed for immediate feedback. The choices and primary action stay together. [W3Schools HTML quiz](https://www.w3schools.com/quiztest/quiztest.asp?qtest=HTML)

## Interaction rules

- The header contains **Home**, a **Practice** dropdown with **All topics** and **Custom practice**, and **Start exam**. Select **Ktether** or **Home** to return to the catalogue. Switching away from an answered practice session or an open exam asks for confirmation.
- Search the catalogue by topic, system, audience, or learning goal. The topic count updates beside the search field. When no topics match, edit the search or select **Clear search** on the status card to restore the full list. Compact topic cards group the learning goal, question count, review status, and start actions.
- **Practice all topics** starts immediately with up to 50 questions. Distribute questions as evenly as the topics' available counts allow, assigning extra questions in catalogue order. If there are more than 50 topics, use the first 50. Present the questions in catalogue order.
- **Practice** and **Exam** on a topic row each start immediately with up to 50 questions from that topic. The topic exam starts its countdown immediately, based on the number of questions available.
- **Custom practice** and **Start exam** open the same allocation controls. Enter a total, select topics, and enter a whole percentage for each. Changing the topic selection splits 100% as evenly as possible. With two topics, editing either share gives the other topic the remainder.
- **Question allocation** requires exactly 100% across the selected topics. For a 50-question session, shares of 30% and 70% allocate 15 and 35 questions when the catalogue has enough. If a share yields a fraction, allocate whole questions first, then give the remaining questions to the largest fractions with ties resolved in catalogue order. **Start practice** is available when every selected topic receives at least one question and has enough questions for its allocation.
- Multiple-answer questions in Practice and Exam say how many choices to select, such as **Choose two answers**.
- Practice shows the question ID beside the question number. Exam shows the topic above the prompt during the attempt and adds the ID beside the topic in results review. The Practice summary and the Exam **Review questions** dialog show each ID beneath its prompt. Mixed-topic reviews show the topic alongside the ID.
- **Practice questions** show the current question number in a single column. **Submit answer** locks and grades the response in place. Blue check marks identify correct choices, red crosses identify incorrect selections, and the explanation appears for either outcome. **Next question** appears with the feedback. On the final question, the feedback comes with **View summary**.
- **Practice summary** shows question prompts and outcomes by default. **Show details** adds selected choices, correct choices, and explanations. **Show minimal** returns to the compact list. Select a prompt to open the full graded question and its source evidence. **Previous question** and **Next question** open adjacent answers, and **Back to summary** returns to the last reviewed row in the selected view.
- **Start exam** defaults to 50 questions, or the available count if fewer are available. The setup shows the time limit before you select **Begin exam**. The countdown allows 42 seconds per question. For example, 25 questions get 17 minutes 30 seconds, 50 get 35 minutes, and 75 get 52 minutes 30 seconds.
- **In the exam**, select a number or use **Previous** and **Next question** to navigate. Choices and flags persist while you move through the questions. The clock keeps running in a background tab and announces the last minute once.
- **Review and submit** shows unanswered and flagged questions with links to revisit them. At zero, the exam locks the recorded answers and opens this review. The learner can inspect locked answers and select **Submit exam** to see results. Unanswered questions are included in the total and labelled **Skipped**. Both modes require an exact choice set for multiple-answer questions.
- **Exam results** appear after final submission and show the score percentage, correct count, incorrect count, and skipped count when applicable. A score of at least 80% passes. **See details** opens the **Review questions** dialog. Open a question for its graded choices, explanation, and source evidence. Below the explanation, **Previous question** and **Next question** open adjacent graded answers, with each button disabled at its end of the exam. **Back to results** sits between them and reopens the dialog at the most recently reviewed row. **Try again** starts a fresh attempt in the same mode.
- **Source evidence** uses the demo’s synthetic files and locations. The reference abbreviates version fingerprints and shows paths relative to the synthetic workspace. Evidence stays text and its freshness is unchecked.

## Responsive and accessible behavior

On narrow screens, the navigation wraps below the Ktether name when space is limited. The Exam shell fills the viewport. The desktop exam workspace uses two columns. At 760 px and below, the progress panel starts collapsed below the question and expands in place. The number buttons have text labels for their statuses and mark the current question for assistive technology. The exam result card centers below the header. Long review tables scroll within the dialog and keep the column headings visible. Tab from **Close** to the scrollable table region to scroll with the keyboard. **Close** or Escape returns focus to the button that opened the dialog.

The reference fills the viewport and scrolls when content exceeds the available height. The Practice summary groups the score, actions, and question list in one card. The list scrolls within the available space so the footer stays in place as questions are added or expanded. The score and actions stack on narrow screens. The compact type scale keeps the button and answer-row hit areas at least 44 px high. Keyboard focus darkens the field border or underlines a choice label.

Use semantic headings and table headers, labelled native controls, and visible focus. Graded choices retain their selection indicators and use color for correctness, with descriptions for assistive technology. Focus moves to the question on navigation and to the results heading on completion. Returning from a review restores focus to the chosen question in the table. Dialogs retain keyboard focus and return it to the triggering control when cancelled. The footer screen selector is for design review.

## Scope

The reference uses static fixtures, in-memory selections, and local assets. The shipped learner scores published packages with the shared core module. See the [MVP delivery plan](../../docs/MVP_DELIVERY_PLAN.md) and [learner acceptance tests](../../docs/TEST_PLAN.md).

The prototype loads the [synthetic topics](prototype-data.js) before the [interaction script](prototype.js) at the end of the HTML. Both are classic scripts so the prototype can open directly from disk. [Reference styles](reference.css) style the prototype's screen selector, and [gallery styles](gallery.css) apply to the screenshot gallery.

## Verification

Chromium exercises immediate Practice feedback, topic exams, percentage-based exam setup, and proportional timing at desktop and narrow widths. It also checks countdown navigation, time expiry and locked review, and final-only grading.
