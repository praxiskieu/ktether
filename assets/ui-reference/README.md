# Ktether UI reference — v2

Open [index.html](index.html) in a browser for the full visual gallery, or [prototype.html](prototype.html) for the interactive learner flow. Both work directly from the filesystem without dependencies, fonts, servers, or network access. The prototype is a design reference, not the platform implementation.

## Deliverables

| File | Purpose |
| --- | --- |
| [01-catalogue.svg](01-catalogue.svg) | 1440 × 1024 desktop list of three quizzes |
| [02-question.svg](02-question.svg) | 1440 × 1024 multiple-answer question and navigation |
| [03-results.svg](03-results.svg) | 1440 × 1024 result, explanation, and evidence treatment |
| [04-mobile-question.svg](04-mobile-question.svg) | 390 × 844 mobile question composition |
| [prototype.html](prototype.html) | Responsive catalogue → single answer → multiple answer → submission confirmation → results |

SVGs contain editable text and vector geometry. They can be opened in a browser or imported into a design tool. The HTML files are the responsive behavior reference; the SVGs are static composition references, not screenshots. No image-generation tool or external assets were used.

## Design decisions

Use a conventional practice-quiz interface: a small navigation bar, topic list, question, and results. [ExamPrepper](https://www.examprepper.co/) is the reference for straightforward topic browsing; this is an original layout, not a reproduction of its branding or exam content. The main actions are choosing a topic, answering, and reviewing answers. Avoid accounts, rankings, progress history, generation controls, or browser approval tools: those would imply features outside the local MVP.

Use white backgrounds, black text and navigation, light grey dividers, and blue links/buttons/selection states. Use ordinary Arial/Helvetica typography, 27–30 px page headings, modest 4 px control corners, and a single content column. Remove hero copy, decorative icons, coloured information panels, numbered cards, and the question sidebar. Correctness is written as “Correct” or “Incorrect”; it does not depend on colour. No gradients, promotional slogans, or remote font dependencies.

| Token | Value | Use |
| --- | --- | --- |
| Background | `#FFFFFF` | Main canvas |
| Surface | `#FFFFFF` | Cards, controls, question panel |
| Ink | `#111111` | Headings and body |
| Muted | `#555555` | Supporting text |
| Action | `#185ADB` | Primary buttons, selected controls |
| Tint | `#F1F5FF` | Selected answer background |
| Border | `#DDDDDD` | Decorative dividers and card boundaries |
| Focus | `#185ADB` | Visible keyboard focus |
| Navigation | `#111111` with white text | Header |
| Spacing | 4, 8, 12, 16, 24, 32, 48 px | Layout and component rhythm |
| Corners | 4 px controls; flat sections | Consistent surface hierarchy |

Native radio and checkbox controls retain platform affordances; border tokens for decorative panels are not intended to be the sole indicator of an interactive state. Review contrast on actual target browsers before production acceptance.

## Interaction rules

- Catalogue: show learning goal, question count, and recorded review status. “Reviewed” means the content has a human review record, not authenticated reviewer identity or current evidence freshness.
- Question: single answers use radio controls; multiple answers use checkboxes and “Select all that apply.” Choices remain in memory while navigating. No answer correctness is displayed before submission.
- Submission: a modal explicitly confirms submission; blank questions count as incorrect after confirmation. Cancelling preserves answers. Leaving a started attempt also asks before discarding selections. Reloading or closing loses the attempt.
- Results: use exact-set scoring. Show selected and correct answers, explanation, and recorded path/location/version. Open incorrect question details initially; correct question details remain expandable.
- Evidence: display a location to open outside the app. Do not create a browser file-read endpoint or pretend source paths are clickable integrations. Always say freshness is unchecked. Fingerprints and line locations in this reference are illustrative placeholders, not validated evidence.
- Retake: explicitly start a fresh in-memory attempt. No history, login, server submission, telemetry, or storage is implied.
- Designer preview: the footer selector can jump to single answer, multiple answer, results, loading, empty, and error states. It is a reference-only control and must not ship in the learner product. Empty/error retry controls return to synthetic catalogue data; they do not call a server.

## Responsive and accessibility handoff

Desktop: cap the main container at 1000 px including 24 px gutters; the question container narrows to 900 px. Catalogue items are flat rows with the Start quiz button to the right. At 600 px or less, use 20 px gutters and smaller headings. Question options remain full-width. There is no question sidebar. Use natural page scrolling, with no fixed controls covering content.

Use semantic headings, fieldset/legend, real labelled inputs, native buttons, and native details/summary. Preserve visible focus, a skip link, logical tab order, text status, and minimum 44 px button targets. Focus returns to the main region on screen changes. Respect reduced motion. Test a full keyboard flow, dialog focus return/Escape, screen-reader result announcement, 200% zoom, and narrow widths in production; no browser accessibility certification is claimed here.

## Scope and verification

All three topics, questions, answer keys, review labels, evidence locations, and scores are synthetic design data. The preview does not validate package schemas or evidence, prepare approval digests, access source files, or run AI. Its tiny scoring routine illustrates the intended behavior; production must use the shared core scoring module.

Source references: [User journeys](../../docs/USER_JOURNEYS.md), [API and data contracts](../../docs/API_AND_DATA_CONTRACTS.md), [MVP delivery plan](../../docs/MVP_DELIVERY_PLAN.md), and [MVP tasks](../../docs/MVP_TASKS.md), especially MVP-034–MVP-040. These references supplement those tasks without marking any complete.

## Verification

SVG XML, HTML local references, and Markdown links were checked. A browser renderer is unavailable in this environment; real-browser layout, native dialogs, keyboard behavior, and screen-reader behavior still need verification.
