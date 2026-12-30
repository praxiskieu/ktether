# Test Plan

## Purpose

This plan checks the one-machine quiz MVP in `MVP_SCOPE.md`, `CONTENT_MODEL.md`, `USER_JOURNEYS.md`, `API_AND_DATA_CONTRACTS.md`, and `SECURITY_AND_DATA_HANDLING.md`. The [developer checks](../README.md#run-the-developer-checks) cover workspace compilation, type checking, and schema validation with synthetic Vitest fixtures. The application acceptance cases below are planned.

## What must be proven

1. A creator can use selected local Git and Markdown files to create a draft with an AI agent.
2. An engineering reviewer can verify every answer against its source and record a decision in local JSON.
3. Only valid, approved questions appear in the local browser quiz.
4. A learner can complete single-answer and multiple-answer questions and read useful explanations and references.
5. The local server does not expose source files, drafts, or private data, and a source change can be traced to affected questions.

## Test material

Use the [synthetic retry-runbook fixtures](../examples/retry-runbook/README.md) for repeatable contract checks. They include a Git policy, a standalone Markdown runbook, two quiz topics, both question types, conflicting evidence, and unreviewed and rejected questions. Use dummy markers instead of real credentials in boundary tests.

Use `npm run demo` for the [three published synthetic topics](../examples/synthetic-topics/README.md). The demo startup test checks both question types and current recorded evidence for every topic in a temporary workspace.

For the final pilot, also use one real engineering source set approved for the team's chosen AI model. The engineering reviewer checks **every** question intended for the learner, not just a sample. Keep real source text out of shared test reports.

## Test levels and ownership

| Level | Owner | What it proves |
| --- | --- | --- |
| Local automated checks | Developer | JSON contract, IDs, source references, approval filtering, scoring, version checks, read-only API behavior |
| Manual content review | Engineering reviewer | Technical truth, clear language, useful distractors, and evidence for each answer |
| End-to-end local trial | Creator and a new engineer | The full create, review, export, learn, and quiz journey works on one machine |
| Local operations check | Operator | Server start, content update, backup, restore, and source change report work as documented |

## Question quality review

Review each candidate question using the table below. A question fails if any required check fails; the reviewer fixes it and reviews it again or rejects it.

| Check | Pass condition |
| --- | --- |
| Learning goal | The question checks the stated engineering goal or process, not an unrelated fact. |
| Clear wording | An engineer can understand the prompt without guessing which situation or version it means. |
| Correct answer | The selected answer IDs match the evidence at the recorded source version. |
| Other choices | Other choices are plausible enough to test understanding but are clearly wrong under the stated conditions. |
| Multiple-answer question | The prompt makes it clear that more than one answer may be correct; all correct choices are supported. |
| Explanation | It explains the correct answer and helps the learner understand the process. |
| Source reference | The reviewer can open the named local file and find the cited heading or lines. |
| Conflicts and gaps | If sources disagree or omit a necessary fact, the question stays unapproved until an engineer resolves it. |
| Sensitive content | No secret, private customer information, or unrelated source excerpt appears in the quiz. |

The validator checks format and references; it cannot replace this human review.

## Contract and evidence tests

| ID | Scenario | Expected result |
| --- | --- | --- |
| D1 | Use a valid reviewed package with `schemaVersion: "1"`. | Export succeeds and the local quiz loads it. |
| D2 | Remove a required field, duplicate an ID, or refer to a choice or source ID that does not exist. | Validation fails with the affected ID; the published package is not replaced. |
| D3 | Give a `single_answer` question two correct IDs or a `multiple_answer` question one correct ID. | Validation fails. |
| D4 | Remove an explanation, source location, or selected source file. | The affected approved question cannot be exported. |
| D5 | Make a source reference's version differ from the recorded source file version. | Validation fails with the affected question and source IDs. |
| D6 | Change a cited Git file or Markdown file after export. | The change check lists questions citing that source for engineering review. It does not claim the answer is wrong. |
| D7 | Edit the answer or explanation of an approved question. | Tool edits clear approval; manual edits cause a digest mismatch. Export fails until explicit review is recorded again. |
| D8 | Add an optional field to schema version `"1"`, then try an unsupported schema version. | The reader accepts the compatible field and clearly rejects the unsupported version. |

## Approval and local access tests

There are no user accounts or role permissions in the MVP. The engineering approval is a **manual decision recorded in a local file**, and a reviewer name is not authenticated identity. Test the actual controls below rather than claiming that the product can prove who edited a file.

| ID | Scenario | Expected result |
| --- | --- | --- |
| A1 | Keep one question `draft` and one `rejected`; approve another with a reviewer name. | Only the approved question appears in the exported quiz. |
| A2 | Mark a question `approved` without a reviewer name. | Export refuses that question. |
| A3 | Leave every question unapproved. | No empty learner quiz is offered. |
| A4 | Request a draft file, source path, or arbitrary file through the browser API. | The local server does not return the file. Only approved quiz content is exposed. |
| A5 | Start the server and check its listening address. | It listens on loopback only and is not reachable through the machine's network address. |
| A6 | Put a dummy secret marker and instruction-like text in an unselected fixture file. | The collector and agent input do not include the unselected file; no marker appears in draft, package, or logs. |
| A7 | Put instruction-like text in a selected source file. | It is treated as source data; it cannot change allowed paths, trigger publishing, or approve a question. A reviewer checks the draft. |

Check the intended operating-system user's access to local working files. A shared-machine or multi-user permission model is outside this MVP.

## Learner journey and API tests

Run `npx playwright install chromium` and `npm run test:e2e` for the desktop and 390 px Chromium acceptance suite. It starts the built server on loopback with isolated synthetic packages. The suite exercises retry requests against the actual endpoints after an injected transport failure and replaces a synthetic package atomically during an open attempt. Screenshots of the catalogue, questions, results, and status states are saved in `test-results/`.

The visual review uses those screenshots at 1440 px and 390 px and checks the gutter change at 600 px. On narrow screens, the navigation sits beneath the Ktether name, topic actions sit below each description, and the Exam progress panel starts collapsed. The Exam shell fills the viewport in the workspace and on the results screen. Long evidence paths wrap, and the results dialog keeps its column headings visible while scrolling.

| ID | Scenario | Expected result |
| --- | --- | --- |
| U1 | Read an original local document, then open a quiz for its topic. | The learner finds the quiz without a separate learning page. |
| U2 | Submit a correct and an incorrect single-answer response. | Each is scored correctly; the correct answer and explanation appear after submission. |
| U3 | Open a multiple-answer question, then submit a correct, partial, or extra set of choices. | The question shows how many choices to select. Only the exact correct set receives credit. |
| U4 | Open a source reference after a quiz. | The path and location identify the original file the learner can read outside the app. |
| U5 | Call `GET /api/v1/quizzes` and `GET /api/v1/quizzes/{quizId}`. | The list contains only valid exported quizzes; detail returns the approved JSON. An unknown ID returns the documented `404`. |
| U6 | Submit a quiz, then inspect server requests and attempt storage. | Scoring happens in the browser; no answer submission API or shared attempt record exists. |
| U7 | Export a new quiz version while an attempt is open, then start another attempt after reload. | The first attempt uses its loaded version; the new attempt shows the new version. |
| U8 | Start practice from the Home action or a topic row. | Both start immediately with up to 50 questions. The all-topic session redistributes unused places from smaller topics, presents questions in catalogue order, and keeps selections and evidence independent when question IDs match. |
| U9 | Set a custom total of 50 and use 30% and 70% across two topics with sufficient questions. | The dialog plans 15 and 35 questions. Invalid totals, percentages, and per-topic counts prevent starting. Equal allocation remainders are resolved in catalogue order. |
| U10 | Publish a new version after opening setup, or retake after submission. | A changed catalogue requires a fresh plan. Retake clears selections and uses the same loaded questions. |
| U11 | Submit an individual Practice answer. | Feedback and evidence appear, the answer locks, and the learner can proceed. The Practice summary lists graded questions inline and includes a control for showing choices and explanations. |
| U12 | Start a topic or custom Exam, then flag a question and revisit it. | The countdown allows 42 seconds per question. Answers and flags persist through navigation. The final submission review lists unanswered and flagged questions. |
| U13 | Let an Exam expire and submit. | The answers lock at zero and the submission review opens. Results score the exact answers, report skipped questions, and use 80% as the passing threshold. The review dialog supports revisiting adjacent graded answers. |

Correct answer IDs are present in the browser's approved JSON. The test checks that the UI waits until submission to **display** them; it does not treat them as secret from a person inspecting the browser.

### Keyboard, zoom, and safe-text checks

Use the production server and a synthetic published quiz with both question types, literal HTML in a choice, a literal script tag in a prompt or explanation, and a long recorded source path.

1. Use Tab and Enter from the catalogue to activate **Skip to content** and start **Practice all topics** or a topic's **Practice** action. Open **Custom practice** from Home and check that focus stays in the setup dialog and returns to the trigger on Escape. Complete a single-answer question with Space and the arrow keys, and a multiple-answer question with Tab and Space. Check labelled groups, visible focus, and 44 px action targets, including the full radio and checkbox rows.
2. In Practice, select **Submit answer** and verify focus moves to the feedback heading. In Exam, open **Review and submit**. Verify Tab and Shift+Tab cycle through the dialog controls. Press Escape and confirm focus returns to the trigger and selections are retained. Reopen and submit using the keyboard.
3. Check that focus moves to the summary or results heading and the accessibility tree associates it with the score. Open **Review questions**, scroll using the keyboard, and select a row. Check the correctness labels and confirm that returning restores focus to that row. Check that the synthetic markup appears literally, creates no HTML elements, and executes no script.
4. Repeat at a 390 px viewport and at 200% browser zoom. Check that the catalogue, question, dialog, and long evidence path fit without horizontal page scrolling.

MVP-039 was verified in Chromium 161 at 390 px and at native 200% zoom from a 780 px viewport. The browser accessibility tree exposed the focused results heading and score description.

## After-start and recovery checks

Perform these checks after the first local setup, after an application update, and after restoring a backup. Use the [installation walkthrough](DEPLOYMENT_RUNBOOK.md#exercise-installation-through-restore) for the synthetic commands.

1. Start the server on the configured loopback address and open the browser app. Confirm the quiz list and one full attempt work.
2. Confirm the expected `schemaVersion`, quiz `contentVersion`, title, and approved question count from the read-only API.
3. Try exporting malformed reviewed JSON. Confirm the earlier valid package remains readable and no partial package is served.
4. Back up the source manifest, instructions, reviewed JSON, and approved package to the location selected by the operator. Restore to an approved test location; validate the JSON and check one quiz in the browser. Restore any locally maintained Markdown source needed to inspect references.
5. Check logs for expected run IDs, statuses, and error IDs. Confirm they do not contain source bodies, answers, dummy credentials, or full AI prompts.

## Release gate

The [Native CI workflow](../.github/workflows/native-ci.yml) first lints workflows and CI shell scripts and audits locked dependencies at high severity. The Ubuntu 24.04 repository checks and the learner image checks start in parallel after that job passes. Repository checks cover Chromium, source selection, digests, backup, and restore. The container smoke test checks startup health, the non-root user, the built browser asset, and the bundled synthetic catalogue and quiz detail. Record the workflow run and runner versions alongside the [Ubuntu boundary probe](../instructions/ubuntu-local-model.md#check-the-boundary-with-synthetic-sources) and the [manual macOS Lima verification](../instructions/macos-local-model.md#run-the-markdown-verification).

The local MVP is ready for an internal trial only when the contract and access tests pass, the engineering reviewer approves every exported question against its source, both learner question types work end to end, the server runs only on loopback, and a backup can be restored and used. Record any known limitation next to the trial result. Do not call an unreviewed AI draft an approved quiz.

## Later test scope

Tests for Confluence tokens, shared accounts, authenticated reviewer identity, multi-user permissions, server-side scoring, AI generation in the GUI, and cross-device data belong to later phases.

## Architecture review regression cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| R1 | Manually edit prompt, choice, answer, explanation, reference, topic learning goal, or linked process while leaving approval fields intact. | Export rejects the mismatched digest without rewriting approval. Explicit review is required. |
| R2 | Change a cited Git file without committing, keeping manifest and reference versions unchanged. | Fresh hash check blocks export; change check lists dependent question IDs. |
| R3 | Commit an unrelated file without changing any cited file bytes. | No false content-change report for unchanged evidence. |
| R4 | Remove source folders after export and start the server. | A valid package still loads; server does not attempt source access. Re-export fails until evidence is available. |
| R5 | Select an escaping symlink, ignored file, binary file, excluded credential path, or oversized input. | Apply selection rules and actionable errors; no unselected content reaches agent input. |
| R6 | Cite a repeated heading or an out-of-range line. | Authoring validation rejects the location; reviewer must choose an unambiguous location. |
| R7 | Change evidence cited only through a linked engineering process. | Change check lists dependent questions; export requires updated evidence and explicit review. |
| R8 | Run the digest calculation on JSON objects with reordered keys, then reordered answer choices. | Object-key order preserves digest; choice-array order changes it. Use shared canonicalization fixtures in CLI and server. |
| R9 | Use a published package after its source changes, then remove the package and reload. | Recorded-evidence notice is visible; removal withdraws it from subsequent list/detail requests. An already loaded attempt retains its package. |

The internal trial also requires the executable setup guide and synthetic workflow listed in `MVP_REVIEW_DECISIONS.md`. Follow the [pilot protocol](PILOT_PROTOCOL.md) and record measurements, misses, and resulting fixes in a private copy of the [results template](PILOT_RESULTS_TEMPLATE.md).
