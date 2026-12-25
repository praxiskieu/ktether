# API and Data Contracts

## Scope

This document defines the MVP contract between the local content exporter, the small local server, and the browser quiz. It follows `CONTENT_MODEL.md`, `CONTENT_GENERATION_WORKFLOW.md`, and `ARCHITECTURE.md`.

The MVP runs on one machine. The server reads approved JSON packages and exposes a read-only API on a loopback address. The browser scores answers locally. There is no API for uploading sources, calling AI, approving questions, saving attempts, or sharing quizzes with other machines.

## Contract boundaries

```mermaid
flowchart LR
    A["Reviewed local JSON"] --> B["Validator and exporter"]
    B --> C["Approved package JSON"]
    C --> D["Loopback server"]
    D --> E["Browser quiz"]
```

| Boundary | Data allowed across it | Data kept outside |
| --- | --- | --- |
| Reviewed file to exporter | Draft and review records, selected source metadata | Unselected local files and credentials |
| Exporter to approved package | Only approved questions, quiz metadata, explanations, reference metadata, and version information | Rejected or draft questions; full source files; model credentials |
| Local server to browser | List of available quizzes and a selected approved quiz package | Raw repository files, draft files, review workspace, and arbitrary local paths |

The API returns correct answer IDs as part of the approved package. Practice displays them after the learner submits a question. Exam displays them after final submission. Learners can inspect the package, so both modes are intended for self-assessment.

The [draft contract](CONTENT_MODEL.md#draft-schema-version-1) applies to authoring files. Its `evidenceGap` field records unresolved questions for engineering review.

## Approved package format

The exporter writes **one UTF-8 JSON file per quiz**. Use the [published JSON Schema 2020-12](../packages/core/schemas/published.schema.json) from `@quiz/core/schemas/published.schema.json` and the `PublishedQuizPackage` type from `@quiz/core`. With Ajv 2020-12, register the draft and reviewed schemas and the `date-time` format before compiling the published schema.

| Top-level field | Type | Rule |
| --- | --- | --- |
| `schemaVersion` | string | Required. MVP reader supports `"1"`. |
| `sourceSet` | object | Required. ID, selected paths, `roots` (ID and absolute local path), and collection configuration used to create the quiz. |
| `sourceFiles` | array | Required and nonempty. Include source records referenced by exported content. Each has an ID, `rootId`, root-relative path, kind, and SHA-256 `version`. Git records also have `gitCommit`. |
| `topic` | object | Required. Product or system, engineering audience, title, and learning goal. |
| `engineeringProcesses` | array | May be empty. A quiz testing a named process points to a process in this array. |
| `contentWorkflow` | object | Required. ID, version, and creation steps. This is distinct from the process being taught. |
| `generationRun` | object | Required. Links the topic, source set, content workflow, requested question count, instructions version, and generation time. |
| `quiz` | object | Required. ID, `contentVersion`, topic ID, title, a nonempty list of question IDs, and optional engineering process ID. |
| `questions` | array | Required and nonempty. Only approved questions with reviewer names. |

A question has `id`, `quizId`, `prompt`, `type`, `choices`, `correctChoiceIds`, `explanation`, `sourceRefs`, and `review`. Each choice has an ID and text. Each source reference has a `sourceFileId`, a readable location such as `heading` or line range, and `sourceVersion`. The exact reviewed decision is preserved as `review.status: "approved"` and a nonempty `review.reviewerName`, UTC `review.reviewedAt`, and matching `review.contentDigest`. The digest algorithm and source selection rules are defined in [MVP review decisions](MVP_REVIEW_DECISIONS.md).

The [package-only gate](#package-only-server-validation) combines schema, relationship, and digest validation over the recorded content.

Source paths are local paths interpreted on the same machine; the browser may display them to help the learner open the original document outside the quiz. The server does not provide a route that reads an arbitrary path from the browser. The package contains source metadata, not raw repository content.

### Minimal package example

This example uses illustrative names and a placeholder source fingerprint. It does not describe a real product or repository.

```json
{
  "schemaVersion": "1",
  "sourceSet": {
    "id": "set-1",
    "selectedPaths": [
      "<absolute selected directory>"
    ],
    "roots": [
      {
        "id": "root-1",
        "path": "<absolute selected directory>"
      }
    ],
    "collectionConfig": {
      "additionalExtensions": [],
      "maxFileBytes": 1048576,
      "maxFiles": 200,
      "maxTotalBytes": 20971520
    }
  },
  "sourceFiles": [
    {
      "id": "src-1",
      "sourceSetId": "set-1",
      "kind": "markdown",
      "path": "retry.md",
      "version": "sha256:<64 lowercase hex characters>",
      "rootId": "root-1"
    }
  ],
  "topic": {
    "id": "topic-1",
    "product": "Example system",
    "title": "Retry procedure",
    "audience": "engineering",
    "learningGoal": "Find the documented retry procedure"
  },
  "engineeringProcesses": [
    {
      "id": "process-1",
      "topicId": "topic-1",
      "name": "Retry procedure",
      "sourceRefs": [
        {
          "sourceFileId": "src-1",
          "heading": "Retry procedure",
          "sourceVersion": "sha256:<64 lowercase hex characters>"
        }
      ]
    }
  ],
  "contentWorkflow": {
    "id": "workflow-1",
    "version": "1",
    "steps": [
      "collect",
      "draft",
      "review",
      "validate",
      "publish-locally"
    ]
  },
  "generationRun": {
    "id": "run-1",
    "contentWorkflowId": "workflow-1",
    "topicId": "topic-1",
    "sourceSetId": "set-1",
    "requestedQuestionCount": 1,
    "instructionsVersion": "1",
    "generatedAt": "<ISO 8601 time>"
  },
  "quiz": {
    "id": "quiz-1",
    "contentVersion": "1",
    "topicId": "topic-1",
    "engineeringProcessId": "process-1",
    "title": "Retry procedure",
    "questionIds": [
      "q-1"
    ]
  },
  "questions": [
    {
      "id": "q-1",
      "quizId": "quiz-1",
      "prompt": "Which document should you read for the retry procedure?",
      "type": "single_answer",
      "choices": [
        {
          "id": "a",
          "text": "The retry runbook"
        },
        {
          "id": "b",
          "text": "The UI style guide"
        }
      ],
      "correctChoiceIds": [
        "a"
      ],
      "explanation": "The retry runbook contains this procedure.",
      "sourceRefs": [
        {
          "sourceFileId": "src-1",
          "heading": "Retry procedure",
          "sourceVersion": "sha256:<64 lowercase hex characters>"
        }
      ],
      "review": {
        "status": "approved",
        "reviewerName": "<engineering reviewer>",
        "reviewedAt": "<UTC RFC 3339 review time>",
        "contentDigest": "sha256:<reviewed-content digest>"
      }
    }
  ]
}
```

The placeholders must be replaced with actual recorded values before export. The example is a shape example, not a ready-to-publish package.

## Local read-only API

The server serves the browser app and the endpoints below from the same loopback origin. The path names are the MVP API contract; they do not require a particular programming language or framework.

| Method and path | Response | Notes |
| --- | --- | --- |
| `GET /api/v1/quizzes` | JSON list of quiz summaries: `id`, `title`, `product`, `audience`, `learningGoal`, `contentVersion`, `questionCount` | Derived from validated approved packages. Does not return draft questions. |
| `GET /api/v1/quizzes/{quizId}` | The approved package JSON described above | `quizId` must match an exported quiz ID; do not use it as a file path. |

The catalogue returns HTTP `200` with a JSON array, including `[]` when the index is empty. Each summary's title comes from the quiz, and its product, audience, and learning goal come from the linked topic. The question count is the number of approved questions in the published package. Catalogue responses use `Cache-Control: no-store`.

The detail route looks up `quizId` directly in the validated index. Published IDs are 1 to 120 ASCII characters, start with a letter or digit, and may also contain periods, underscores, and hyphens. The route returns the approved package as JSON with HTTP `200`, or HTTP `404` with `{"error":"quiz_not_found"}` for an unknown ID. Detail responses use `Cache-Control: no-store`. The server excludes unreadable and invalid packages from the index and reports the errors to the local operator.

Use the loopback address and port printed at startup. The server requires a single `Host` header matching `127.0.0.1:<port>` and returns HTTP `400` with `{"error":"invalid_host"}` for a mismatched or duplicate host header. On port 80, the header can omit the port. The server sends no CORS permission headers.

The MVP has no `POST` endpoint. The browser keeps the current answers in memory for the attempt and uses `isCorrectAnswer(question, selectedChoiceIds)` from `@quiz/core`. A single-answer response must select the one correct ID. A multiple-answer response must select every correct ID exactly once in any order. Partial, duplicate, or extra selections receive no credit. Practice requires an answer for each question. Exam includes skipped questions in the score denominator and reports them separately. The browser does not send attempt results to the server.

Practice and Exam use the same read-only endpoints. The browser builds a plan from catalogue counts, fetches each selected package, and checks the loaded ID, version, and question count against the plan. Topic starts take up to 50 questions. **Practice all topics** distributes up to 50 across topics as evenly as availability allows. Both custom setups use the learner's total and topic percentages. If a selected package changes or disappears before loading, the learner reloads the catalogue and starts again. The attempt uses catalogue and package order, keeps each question paired with its original package for evidence, and retains the loaded question set on retake. Exam timing and the 80% passing threshold are applied in the browser.

## Validation before export

1. Parse the JSON and check the supported `schemaVersion`.
2. Check unique IDs and every relationship: `sourceSet`, `sourceFiles`, `topic`, optional engineering process, workflow, generation run, quiz, questions, and choices.
3. Check that every exported question is approved with a nonempty reviewer name. Require a matching reviewed-content digest and review timestamp. An edited question must be reviewed again; reject a manually edited approved record whose digest no longer matches. Never refresh the digest automatically during export.
4. Check at least two choices per question. `single_answer` has exactly one correct choice ID; `multiple_answer` has at least two. Correct IDs must be unique and present in the question's choices.
5. Check that each question has a nonempty explanation and at least one reference to a selected, readable source location. Each reference's `sourceVersion` must match the recorded source file SHA-256 version and a fresh hash of the current source bytes. Apply these checks to linked engineering-process evidence too. A changed or missing source blocks export until evidence is recollected and reviewed.
6. Exclude draft and rejected questions. Update `quiz.questionIds` to the exported IDs and reject an empty quiz.
7. Write a complete, validated package to a temporary local file and replace the published package only after the full write succeeds. An error leaves the earlier valid package intact.

These checks prove structure and traceability, not factual correctness. The engineering reviewer checks the meaning of every answer against the original source.

### Approved package projection

`prepareApprovedExport(input, { configPath, previousPackage })` from `@quiz/cli` takes parsed reviewed JSON and returns a validated in-memory published package. It validates the reviewed input and the approved questions' live evidence before projecting it. The projection preserves question order from `quiz.questionIds`, retains only the linked process and cited files with their roots, and lists those exact file paths under `sourceSet.selectedPaths`. It preserves digest-covered records and existing approvals. The input document remains unchanged.

Supply the prior published package when updating a quiz. If the quiz content, approved question membership or order, or referenced evidence changes, the new package needs a different `quiz.contentVersion`. Changes limited to reviewer metadata, generation provenance, Git HEAD with identical evidence, or source record ordering can reuse the existing version.

`publishApprovedPackage(input, { configPath, out })` is the CLI publication entry point. It reads the previous `<quiz-id>.json` under a per-quiz lock and passes it to the projection. The exporter writes to a private temporary directory on the same filesystem and validates the serialized bytes with the package-only validator before the final rename. Temporary files use a `.tmp` extension. A validation or write error leaves any previous package in place.

## Version and compatibility rules

| Change | Required handling |
| --- | --- |
| Fix wording, answer, explanation, or referenced evidence in a question | Clear that question's approval; review it again; export a new `quiz.contentVersion`. |
| Add or remove an approved question | Export a new `quiz.contentVersion`; keep unchanged question IDs stable. |
| Change a cited Git file or Markdown file | Report affected question IDs by comparing file-byte SHA-256 fingerprints; review the effect before re-export. A changed source does not prove the answer is wrong. |
| Add an optional JSON field without changing existing meaning | Keep `schemaVersion: "1"`; readers may ignore unknown optional fields. |
| Rename or remove a required field, change the meaning of an existing field, or change answer scoring | Create a new `schemaVersion` and update the validator and reader together. The MVP reader rejects unsupported versions with a clear error. |

`schemaVersion` is the data format version. `quiz.contentVersion` is the revision of one quiz. Source versions identify the files that supported a review. These three values must not be used in place of one another. A quiz in progress uses the package loaded at its start; a new export is loaded on a new page load, so one attempt does not mix question revisions.

## Contract limits

The server binds to `127.0.0.1` or another loopback address. It serves only the approved package and app assets, not the source repository or draft directory. There is no login in the MVP. Correct answers are visible to anyone who can inspect the local JSON or API, so results are for self-check, not a trusted assessment. Confluence, shared deployment, remote APIs, user records, and server-side scoring belong to later phases.

## Package-only server validation

The Node.js entry point `@quiz/core/package-validation` exports `validatePublishedPackage(input)` and `validateReviewedPackage(input)`. Given parsed JSON, the gate checks the relevant schema and content relationships, then compares the stored digest for each approved question. It returns either `{ ok: true, value }` with the validated package or `{ ok: false, stage, issues }`. Missing, malformed, or mismatched approval digests produce `approval_content_changed` with the affected question ID. Reviewed packages may include draft and rejected questions without active approval records.


The server validates package structure, relationships, recorded reference versions, scoring rules, and approval digests without opening source paths. Source existence, locations, and freshness are checked only during authoring/export. A valid published package can load when its original sources are unavailable. The UI labels evidence as the recorded version, with current freshness unchecked. Existing packages are retained after a source change; the operator may withdraw one by removing its published file. A subsequent reload updates the quiz index. See `MVP_REVIEW_DECISIONS.md` for details.

### Published-package index

The server scans the configured published directory at startup and for each catalogue or detail request. It reads regular, non-hidden `.json` files at the top level, ignores subdirectories and export temporary files, and rejects symbolic links. It validates UTF-8 JSON through the shared package-only gate and indexes packages by the validated `quiz.id`. If several valid files share an ID, every copy is excluded. The operator sees structured diagnostics for unreadable files, failed validation, and collisions. A missing published directory yields an empty index.

Each API request uses its own snapshot of the validated packages. After an atomic export replaces a package, the next request sees the new version. After a package is removed, the next catalogue omits it and detail returns `quiz_not_found`. Both responses use `Cache-Control: no-store`. A client keeps the package it downloaded at the start of an attempt until that attempt ends.

The CLI's `checkPublishedSources(input, configPath)` checks published evidence against the current configured selections. Its comparison uses the fingerprints stored in the published package, so recollecting sources does not reset the baseline. Each issue identifies the source and lists its affected questions once in quiz order. The check reads source bytes without updating the package, manifest, or approvals.

## Validation diagnostics

`ktether validate` runs package validation first. It then matches cited source records against the local manifest, limits access to the project's configured selections, and uses fresh bytes to verify fingerprints and evidence locations. Draft validation checks all citations and reports `evidence_unresolved` by question ID. Reviewed validation checks citations on approved questions and their linked engineering process. Neither stage writes review metadata, the manifest, or published content.

Use `validatePackageJson(text, stage)` from `@quiz/core/package-validation` for JSON text, or `validateDraftPackage`, `validateReviewedPackage`, and `validatePublishedPackage` for parsed values. The stage is `draft`, `reviewed`, or `published`. Failures include stable issue codes, the affected record and related IDs where available, and the relevant field or schema pointer. Malformed JSON returns `invalid_json` with a line and column when the parser supplies them.

Use `formatValidationErrors(failure)` from `@quiz/core` for CLI and local operator output. The formatter uses fixed messages and structured diagnostics. Free-form or credential-shaped IDs are redacted. See [security and data handling](SECURITY_AND_DATA_HANDLING.md#logs-and-errors).
