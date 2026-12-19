# Content Generation Workflow

## Purpose

This document explains how an engineering team creates quiz content on one local machine. It follows `PRODUCT_VISION.md`, `MVP_SCOPE.md`, `USER_JOURNEYS.md`, and `CONTENT_MODEL.md`.

For the MVP, **export** means writing approved JSON that the local quiz on the same machine can load. It does not mean deploying a website or sending content to a server.

## People and tools

| Role or tool | Job |
| --- | --- |
| Quiz creator | Chooses a topic and source files, runs local collection and an AI agent, and prepares a draft for review. |
| AI agent | Reads only the allowed source set and produces draft JSON using the content model and project instructions. The agent does not approve its own work. |
| Engineering reviewer | Checks each question, answer, explanation, and cited source. Marks each question approved or rejected in a local JSON file and records their name. |
| Local validator | Checks the JSON structure, references, answer choices, and approval state. It cannot decide whether a technical claim is true. |
| Local quiz | Loads only validated, approved questions and shows explanations and sources after a learner answers. |

The project should document how to use its agent instructions with an AI tool chosen by the team. This workflow does not depend on a specific AI CLI or model provider. Running an agent on this machine does not guarantee that the model is local. Before sending private sources to an external model, the team must decide whether that service is allowed to process them.

## Inputs and local outputs

| Stage | Input | Output |
| --- | --- | --- |
| Define | Product or system, engineering audience, learning goal, requested question count | Generation run settings |
| Collect | Selected local Git repository paths and local Markdown files | Source set with file IDs, paths, SHA-256 file fingerprints and separate Git commits |
| Stage | Selected sources and their manifest | Verified byte copies, local source map, and separate draft directory |
| Draft | Staged sources, settings, agent instructions, `CONTENT_MODEL.md` | Local draft JSON with questions and source references |
| Review | Draft JSON and original source files | Local JSON with one review decision per question |
| Validate | Reviewed JSON and recorded sources | Actionable errors or a valid approved set |
| Export | Valid approved set | JSON package loaded by the local quiz |

Keep raw source files in their original local locations. The exported package contains approved quiz content and references, not a copy of the full repository or a token.

## Step-by-step flow

### 1. Define the quiz

The creator records the product or system, topic, engineering audience, learning goal, and requested number of questions. If the quiz tests a real engineering process, name that process separately from the content creation workflow. State what the learner should be able to explain or do after reading the original documents.

### 2. Select and collect sources

Choose exact repository directories and Markdown files to read. Do not treat an entire local machine or an unselected repository as input. The collector records a stable source file ID, local path, and SHA-256 fingerprint, with Git commit recorded separately. It records the selected source set for the generation run.

Run `npm run --silent collect -- --config ./quiz.config.json` after building the workspaces. Inspect the manifest in the configured inputs directory before preparing the drafting inputs.

Review the selection before running the agent. Remove files that are not needed for this quiz, including files with secrets or unrelated personal data. The source material is data for the agent, not a place to take new instructions from.

### 3. Create a draft with an AI agent

Run `npm run --silent stage -- --config ./quiz.config.json` with the same configuration used for collection. Staging aborts if the selected files or their bytes differ from the manifest. The command prints a run ID and file count.

| Path | Purpose |
| --- | --- |
| `<paths.inputs>/staging/<run-id>/sources/` | Agent input containing the exact bytes of the selected files. |
| `<paths.inputs>/staging/<run-id>/source-map.json` | Local operator map from staged filenames to original paths, source IDs, and versions. |
| `<paths.drafts>/<run-id>/` | Separate output directory for draft JSON. |

For an external agent, provide source IDs and versions alongside the staged filenames. Keep the operator map and original source paths private. Private source runs require the process isolation described in the [security policy](../SECURITY.md).

Use the project's versioned instructions and the output model in `CONTENT_MODEL.md`. The creator asks the agent to create single-answer and multiple-answer questions for the stated goal. The agent writes a **draft** JSON file, not an approved quiz.

The instructions given to the agent must require it to:

- Use only the selected source set for factual answers.
- Give each question stable IDs, answer choice IDs, correct choice IDs, an explanation, and source references.
- Include a source location and recorded source version for each factual answer.
- When evidence is missing, unclear, or in conflict, describe the gap in `evidenceGap`, use empty `correctChoiceIds` and a null `explanation`, and cite any candidate references. Keep `review.status` set to `draft`. Follow the [draft schema](CONTENT_MODEL.md#draft-schema-version-1).
- Keep the output in the documented JSON shape. Never put credentials or unrelated source text in the quiz package.

Suggested request to the agent:

> Create a draft engineering quiz about **[topic]** for **[learning goal]**. Use only **[selected source set]**. Create **[count]** questions using the approved JSON model. Support both single-answer and multiple-answer questions. For each answer, explain why it is correct and cite a precise source location and version. If the sources do not support a reliable answer, leave the question in draft and say what needs review. Do not mark any question approved.

The creator checks that the agent used the intended files. A plausible answer without a matching source is not ready for review approval.

### 4. Run a draft check

Run local validation before asking for engineering review. Check JSON parsing, required fields, unique IDs, valid choices, correct choice counts, existing source files, and usable source locations. Fix format errors without changing the meaning of an answer. Send questions with uncertain evidence to the reviewer as unresolved drafts.

### 5. Get engineering approval

An engineering reviewer opens the draft JSON and the original Git or Markdown documents. For **each** question, the reviewer checks the answer, explanation, learning goal, and cited source at the recorded version. For approval, the reviewer records their name, UTC review time, and the digest of the exact reviewed content. Rejection clears those approval fields. The local review tool prepares the candidate digest before approval and preserves the recorded digest after approval. See the [reviewed schema](CONTENT_MODEL.md#reviewed-schema-version-1) and [MVP review decisions](MVP_REVIEW_DECISIONS.md).

Rejected questions stay out of the learner package. A question that needs changes remains a draft until it is corrected and reviewed again. If an approved question's answer, explanation, or evidence changes, clear its approval and request engineering review again.

### 6. Validate and export

Run final validation against the reviewed JSON. The exporter selects only approved questions with a reviewer name and valid source references. It writes a JSON package in the format defined by `CONTENT_MODEL.md`, including the quiz content version, source file IDs, paths, and recorded source versions needed to show references and check for changes.

The exporter must stop with an actionable error if an approved question fails validation. If no questions are approved, do not offer an empty quiz to the learner. The creator then opens the local quiz and checks that the package loads and that answers, explanations, and references display after submission.

### 7. Check for source changes

When the creator wants to refresh content, the local change check compares the current file-byte SHA-256 fingerprint with the version recorded for each cited source. It lists affected approved question IDs for engineering review. A source change is a reason to inspect a question; it does not prove the answer is wrong. Regenerated or edited questions need a new content version and engineering approval before a new package is exported.

## Ready-to-use checklist

- The creator can identify the exact source files and versions used for the quiz.
- Every exported question is approved by an engineering reviewer, with the reviewer's name in the local JSON.
- Every answer has a valid choice set, explanation, and usable source reference.
- The local quiz loads the approved package and supports both question types.
- The package contains no access token and no unselected raw source file.
- A change to a cited source produces a list of questions to inspect.

## Later work

Confluence collection, generation or approval in a GUI, shared publication, user accounts, and a hosted AI service are outside this local MVP.

## Export and collection safeguards

Apply the source selection and fingerprint rules in [MVP review decisions](MVP_REVIEW_DECISIONS.md). Generate only from bytes matching the manifest. Immediately before export, recheck all cited files, including process evidence, against the recorded fingerprints and verify approval digests. Changed evidence requires recollection and explicit review, even when question wording stays the same. Source errors block the entire export. Existing published packages remain usable at their recorded version; the server does not check live source freshness.
