# Content Model

## Purpose

This document defines the local content data used by the quiz MVP. It follows `PRODUCT_VISION.md`, `MVP_SCOPE.md`, and `USER_JOURNEYS.md`. It describes data, not a database or a remote service.

## Core relationships

```text
Source Set -> Source File -> Source Reference
Topic -> Engineering Process -> Quiz -> Question -> Choice
Question -> Answer and Explanation
Question -> Source Reference
Question -> Engineering Review
Content Workflow -> Generation Run -> Draft Questions
```

One topic may have more than one quiz. An engineering process is the real process that a quiz teaches, such as handling a failed deployment. A content workflow is the local sequence used to create, review, validate, and publish quizzes. These are different concepts. One source file can support questions in many quizzes. A question may cite more than one place in the source files.

The MVP stores quiz content and approval in local JSON files. The engineering process record is quiz metadata; it does not create a separate process page in the learner interface.

## Records

| Record | Meaning | Required MVP fields |
| --- | --- | --- |
| Source set | The selected input for a generation run. | `id`, `selectedPaths`, `roots` (ID and absolute path), `collectionConfig` |
| Source file | A file from a local Git repository or a local Markdown folder. | `id`, `sourceSetId`, `rootId`, path relative to root, source kind, SHA-256 `version`; `gitCommit` for Git files |
| Topic | What the engineering quiz covers. | `id`, product or system name, title, engineering audience, learning goal |
| Engineering process | The real process being tested. | `id`, `topicId`, name, source references |
| Content workflow | The steps used to prepare a quiz locally. | `id`, version, ordered steps: collect, draft, review, validate, publish locally |
| Generation run | One run of the content workflow with an agent-assisted draft. | `id`, `contentWorkflowId`, `topicId`, `sourceSetId`, requested question count, instructions version, generation time |
| Quiz | A named set of questions for a topic or process. | `id`, `topicId`, optional `engineeringProcessId`, title, `questionIds`, content version |
| Question | One prompt with answer choices. | `id`, `quizId`, prompt, type, choices, answer IDs, explanation, source references, review |
| Choice | One selectable answer. | `id`, text |
| Source reference | Evidence for a question, process, and explanation. | `sourceFileId`, location in file, recorded source version |
| Engineering review | Human decision about one question. | status; `reviewerName`, `reviewedAt`, and `contentDigest` for an approved question |

### Source identity and version

The collected `source-manifest.json` contains `sourceSet` and `sourceFiles`. A file ID is derived from its root ID and relative path, so editing file bytes changes its `version` while preserving its ID. Identical relative paths in distinct roots have different IDs. Each record stores metadata and a fingerprint. The source body stays in the original file.


The source set records exactly which repository and local Markdown paths were selected. A source file has a stable ID within the content set and a local path. For every file, `version` is a SHA-256 fingerprint of the exact bytes, including uncommitted Git changes. Record the Git HEAD separately as `gitCommit` for Git files. A local path or commit alone is not a content fingerprint. The precise digest, root/path, location, and selection rules are defined in [MVP review decisions](MVP_REVIEW_DECISIONS.md).

A source reference names the source file and a readable location, such as a heading or line range. The creator and reviewer must be able to open that location on the same machine. A reference records the version seen during review, not just the current file path. If a file changes, a local check compares its recorded version to its current version and reports affected question IDs.

Use the exact, case-sensitive Markdown heading text with the heading markers removed. Keep inline markup as written. A heading section includes its heading lines and any subsections up to the next heading of the same or higher level, or the end of its containing block. When you supply both forms, every cited line must be within that section. Use a line range for a repeated heading. Ranges use 1-based inclusive line numbers, including blank lines in the file. A terminal line break creates no additional line.

The CLI's `createEvidenceLocationResolver(source, bytes)` verifies a byte snapshot against the source fingerprint and resolves references to line ranges. It recognizes CommonMark headings in `.md`, `.markdown`, and `.mdx` files. It returns structured issues with a source ID and keeps heading text, paths, and source bytes out of diagnostics.

### Questions and answers

- `single_answer`: The question has one correct choice ID.
- `multiple_answer`: The question has at least two correct choice IDs. The learner must select the full correct set to get the question right.
- Answer IDs point to choice IDs; answer text is not stored a second time.
- Every factual answer has an explanation and at least one valid source reference. A missing or conflicting source is recorded for review, not presented as a verified answer.
- Each question has its own review status: `draft`, `approved`, or `rejected`. Only `approved` questions with a reviewer name can enter the local learner quiz. The local file records the review but cannot verify the person's identity.

### Draft schema version 1

The [draft schema](../packages/core/schemas/draft.schema.json) uses JSON Schema 2020-12. Import it from `@quiz/core/schemas/draft.schema.json` and import the shared `DraftQuizDocument` type from `@quiz/core`. With Ajv, use the 2020-12 validator and register the `date-time` format for `generationRun.generatedAt`. Compatible optional fields may appear on draft records.

Every question has `review.status: "draft"`. The draft schema rejects `reviewerName`, `reviewedAt`, and `contentDigest` in a draft's review record.

When evidence is missing, unclear, or conflicting, set `evidenceGap` to a nonblank description of what needs review. Keep the question type and choices, set `correctChoiceIds` to `[]` and `explanation` to `null`, and use `sourceRefs` for any candidate references. An empty reference list is valid for an evidence gap. To prepare the question for human review, resolve the gap, remove `evidenceGap`, and supply the supported answer IDs, explanation, and at least one reference.

The schema checks record structure and field constraints. The shared relationship validator checks IDs and recorded source versions after schema validation.

### Reviewed schema version 1

A reviewed file uses the same top-level fields as a draft and can contain `draft`, `rejected`, and `approved` questions. Import the [reviewed schema](../packages/core/schemas/reviewed.schema.json) from `@quiz/core/schemas/reviewed.schema.json` and the `ReviewedQuizDocument` type from `@quiz/core`. Register the draft schema with the same Ajv 2020-12 instance before compiling the reviewed schema. Both use the `date-time` format.

| Review status | Required content |
| --- | --- |
| `draft` or `rejected` | Omit `reviewerName`, `reviewedAt`, and `contentDigest`. An unresolved question can retain its `evidenceGap`. |
| `approved` | Supply a nonblank `reviewerName`, a UTC RFC 3339 `reviewedAt` timestamp using `Z` or `+00:00`, and a `contentDigest` with the `sha256:` prefix and 64 lowercase hexadecimal digits. Provide a supported answer, explanation, and source references, and omit `evidenceGap`. |

The schema checks the digest format. Approval still requires a human decision, and the reviewed-content checks defined in [MVP review decisions](MVP_REVIEW_DECISIONS.md) verify the digest against the exact reviewed content.

### Content version

`schemaVersion` identifies the JSON format. `contentVersion` identifies one quiz revision. They serve different purposes: changing an answer or explanation changes the content version; changing the file format changes the schema version. A question keeps its stable ID when it is edited so its evidence and review can be tracked. Editing a previously approved question clears its approval and requires engineering review again.

The generation run records which source versions and instruction version were used to create its draft. An approved quiz keeps the versions it was reviewed against. This lets a change check list questions that cite updated sources.

## Validation rules

Call `validateContentRelationships` from `@quiz/core` after validating the draft, reviewed, or published schema. It returns an array of issues with a code, record type, owning ID, field, and related ID when applicable. An empty array means the ID links, quiz membership, and recorded reference versions are consistent. It uses only the document in memory. Source paths, evidence locations, current file bytes, and approval digests have their own validation steps.

1. Record IDs are unique within their record type in a package; choice IDs are unique within their question. Every referenced ID exists.
2. A source reference points to a selected file and a readable location. A missing file or source reference is an authoring/export error. Serving checks the recorded references without opening original files.
3. Each question has at least two choices with distinct IDs. `single_answer` has exactly one correct ID; `multiple_answer` has at least two correct IDs. Every correct ID exists among the question's choices.
4. A question has an explanation and at least one source reference before it can be approved.
5. An approved question has a reviewer name, UTC review timestamp, and matching reviewed-content digest as defined in `MVP_REVIEW_DECISIONS.md`. Draft or rejected questions do not appear in the local learner quiz.
6. The local quiz only loads content that passes package-only validation; the server never opens original source paths. Authoring/export validation additionally verifies current source bytes and locations. It never loads an access token from the content files.
7. `engineeringProcessId`, when present, points to a process in the same topic. Process claims must cite selected source files.
8. Every quiz has a `contentVersion`. A new quiz revision records new review decisions for any edited question.

## Example JSON

This shortened example shows the relationship between source, process, question, answer, review, and content version. A real quiz may contain more questions.

```json
{
  "schemaVersion": "1",
  "sourceSet": {
    "id": "source-set-1",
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
      "id": "source-1",
      "sourceSetId": "source-set-1",
      "kind": "git",
      "path": "retry.md",
      "version": "sha256:<64 lowercase hex characters>",
      "rootId": "root-1",
      "gitCommit": "<recorded Git commit>"
    }
  ],
  "topic": {
    "id": "topic-1",
    "product": "Payments",
    "title": "Payment retries",
    "audience": "engineering",
    "learningGoal": "Understand the documented retry process"
  },
  "engineeringProcesses": [
    {
      "id": "process-1",
      "topicId": "topic-1",
      "name": "Handle a failed payment retry",
      "sourceRefs": [
        {
          "sourceFileId": "source-1",
          "heading": "Retry handling",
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
    "sourceSetId": "source-set-1",
    "requestedQuestionCount": 1,
    "instructionsVersion": "1",
    "generatedAt": "<ISO 8601 time>"
  },
  "quiz": {
    "id": "quiz-1",
    "contentVersion": "1",
    "topicId": "topic-1",
    "engineeringProcessId": "process-1",
    "title": "Payment retries",
    "questionIds": [
      "question-1"
    ]
  },
  "questions": [
    {
      "id": "question-1",
      "quizId": "quiz-1",
      "prompt": "Which document describes the retry steps?",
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
      "explanation": "The retry runbook documents these steps.",
      "sourceRefs": [
        {
          "sourceFileId": "source-1",
          "heading": "Retry handling",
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

The example uses placeholders for local roots, fingerprints, review digest, recorded commit, time, and reviewer. They are not claims about an existing repository.

## Out of scope

The MVP does not model accounts, learner profiles, saved progress across machines, Confluence pages, sales audiences, learning pages, live AI chat, or a service relationship graph. Future source adapters and audiences can reuse record IDs and source references without changing what a question means.
