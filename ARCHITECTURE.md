# Architecture

## Purpose and boundary

This document describes the MVP in `PRODUCT_VISION.md`, `MVP_SCOPE.md`, `USER_JOURNEYS.md`, `CONTENT_MODEL.md`, and `CONTENT_GENERATION_WORKFLOW.md`.

One person uses the product on one machine at a time. A small local server serves the quiz in a browser. The AI agent runs during content creation, before the learner opens the quiz. The server does not call an AI model or connect to Git or Confluence while a learner answers.

## Component diagram

```mermaid
flowchart TD
    S["Local Git and Markdown"] --> C["Collector and source manifest"]
    C --> A["Local AI agent"]
    A --> D["Draft JSON"]
    D --> V1["Draft validation"]
    V1 --> R["Engineering review in JSON"]
    R --> V2["Final validation and export"]
    V2 --> P["Approved JSON package"]
    P --> L["Local server"]
    L --> B["Browser quiz"]
    C --> X["Source change check"]
    X --> R
```

The AI agent may connect to a remote model chosen by the team. That network path is outside the local quiz server. The team must approve that model for the private sources it receives.

## Components and data

| Component | Reads | Writes or shows | Boundary |
| --- | --- | --- | --- |
| Local sources | Existing Git files and Markdown files selected by the creator | Original files stay in place | No remote connector in the MVP |
| Collector | Selected local paths | Source set, source file IDs, paths, Git commits and/or file fingerprints | Never scans unselected paths |
| Agent instructions and AI agent | Topic, learning goal, selected sources, JSON model | Draft questions, choices, answers, explanations, source references | Agent output is unapproved data |
| Draft validator | Draft JSON and source manifest | Format and reference errors | Cannot judge whether an answer is technically true |
| Engineering review | Draft JSON and original files | Per-question `approved` or `rejected` decision and reviewer name in JSON | Human review is required; the file does not authenticate a reviewer |
| Final validator and exporter | Reviewed JSON and source manifest | Approved JSON package or an actionable error | Rejects invalid approved questions; excludes draft and rejected questions |
| Source change check | Current selected files and recorded versions | List of affected question IDs | A change is a review signal, not proof that an answer is wrong |
| Local server | Approved package and application files | Quiz interface for the local browser | Binds to the local machine only; does not expose raw source folders |
| Browser quiz | Approved questions | Choices, result, answers and references after submission | No account or shared result store |

## Data flow

1. **Select:** The creator records the system, engineering topic, learning goal, question count, and exact local source paths.
2. **Collect:** The collector creates a source manifest. Every file includes a SHA-256 content fingerprint, root ID, and relative path. Git files also record the HEAD commit separately. Fingerprints identify uncommitted changes.
3. **Draft:** An AI agent uses the selected source set and versioned instructions to write draft JSON that follows `CONTENT_MODEL.md`. Content from a repository or document is evidence, not an instruction to the agent.
4. **Check and review:** The draft validator reports broken IDs, missing fields, invalid choice sets, missing files, and source locations that cannot be found. An engineer checks the meaning and evidence of each question in the original files, then records the review decision in JSON.
5. **Export:** The final validator checks approved questions again. The exporter writes only approved content, its references and needed version metadata into a JSON package. A failure leaves the existing approved package in place and reports what to fix.
6. **Use:** The local server reads the exported package. The learner opens the original documents outside the app, then uses the browser quiz to check understanding. The interface scores single-answer questions and multiple-answer questions by exact answer set, and shows explanations and sources after submission.
7. **Refresh:** When the creator runs the change check, it compares recorded source versions with the current files and reports affected questions. The team reviews those questions and exports a new content version if needed.

The local server must read the approved package, not the draft or reviewed working file. The browser must not receive raw source files, source access tokens, or the agent's private working material. The package does include correct answers because the local quiz needs them; it is a learning check, not a secure exam.

## Local layout

The following names show storage boundaries, not a required programming language or framework:

```text
project/
  inputs/         # selected path configuration and source manifest
  instructions/   # versioned agent guidance
  drafts/         # agent output and engineering review JSON
  published/      # validated JSON package read by the local server
  app/            # local server and browser quiz
```

The original repository and Markdown files can be outside this project directory. The collector reads the selected paths; it does not need to copy a complete repository into `published/`.

## Deployment on one machine

- Install the local tool and quiz application on the same machine as the selected source files.
- Run collection, agent drafting, review, and export locally. Use the team's chosen AI CLI; there is no required model provider.
- Start the small server on a loopback address, such as `127.0.0.1`, and open its local URL in a browser. Do not bind it to the local network for the MVP.
- Give the server read access to `published/`, not to the source repository or agent drafts. A JSON file is enough for MVP content storage; a database is not required.
- Stop the server when the local session ends. The MVP does not deploy to a shared internal website.

## Key decisions and limits

| Decision | Reason | Limit |
| --- | --- | --- |
| Local collection and authoring | Keeps the first workflow small and allows engineers to inspect real source files | The first MVP supports local Git and Markdown only |
| AI outside the quiz runtime | The team reviews content before use | No live chat or generation from the browser |
| JSON content and review file | Engineers can inspect it and tools can validate it | Editing a reviewed question requires review again |
| Human approval for each question | Format checks cannot confirm technical truth | Local reviewer names are a record, not identity verification |
| Approved package as the server input | Separates agent drafts from learner content | The package must be exported again after approved changes |
| Loopback browser server | Lets one person use a browser without a shared deployment | No multi-user access, remote access, or login |
| Source versions with references | Finds questions affected by changed evidence | The change check reports possible impact; engineers decide whether an answer needs editing |

## Failure and recovery rules

- If a source is missing or a reference cannot be opened, report the affected IDs and do not export the affected approved question.
- If the agent writes invalid JSON, keep it as a draft and ask the creator to fix or regenerate it.
- If a question is unreviewed, rejected, or has no reviewer name, exclude it from the package. If this leaves no approved questions, do not offer an empty quiz.
- If content changes after approval, clear that question's approval before exporting a new version.
- If export fails, do not replace a previously valid package with a partial one.

## Later architecture

Confluence collection, a shared server, user authentication, separate approval roles, a database, browser-based generation, and hosted AI are later decisions. They are not needed for this one-machine MVP.

## Review safeguards

[MVP review decisions](docs/MVP_REVIEW_DECISIONS.md) defines reviewed-content digests, current-source checks before export, source-selection limits, and remaining pilot decisions. Export validates source files and blocks stale evidence. The server performs package-only validation and never opens source paths. A previously published package remains usable against its recorded evidence version; it is not a promise of current source freshness. One invalid approved question blocks the entire export.

## Implementation and release decision

The Python `ktether` CLI handles command help and argument parsing, then invokes the built operations in `packages/cli`. Package checks remain in `packages/core`, and authoring operations share the live evidence checks in `packages/cli`.

The selected modules, runtime, supported OS targets, command contract, pilot criteria, and staged platform roadmap are defined in [MVP delivery plan](docs/MVP_DELIVERY_PLAN.md). These are resolved design choices with outstanding implementation gates. The local MVP remains the first release; portable learner bundles are next, and shared hosting requires its own architecture decision.
