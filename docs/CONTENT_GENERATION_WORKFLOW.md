# Content Generation Workflow

## Purpose

This document explains how an engineering team creates quiz content on one local machine. It follows `PRODUCT_VISION.md`, `MVP_SCOPE.md`, `USER_JOURNEYS.md`, and `CONTENT_MODEL.md`.

For the MVP, **export** means writing approved JSON that the local quiz on the same machine can load. It does not mean deploying a website or sending content to a server.

## People and tools

| Role or tool | Job |
| --- | --- |
| Quiz creator | Chooses a topic and source files, runs local collection, and prepares a draft by hand or with an external agent. |
| AI agent | Reads only the allowed source set and produces draft JSON using the content model and project instructions. The agent does not approve its own work. |
| Engineering reviewer | Checks each question, answer, explanation, and cited source. Marks each question approved or rejected in a local JSON file and records their name. |
| Local validator | Checks the JSON structure, references, answer choices, and approval state. It cannot decide whether a technical claim is true. |
| Local quiz | Loads only validated, approved questions and shows explanations and sources after a learner answers. |

Use the [current authoring instructions](../instructions/authoring-v2.md) with an external agent of your choice or follow them by hand. Before sending private sources to an external model, the team must decide whether that service is allowed to process them.

## Start from chat

Use the [`quiz-authoring` skill](../.agents/skills/quiz-authoring/SKILL.md) in Codex. For example, ask “Create 10 Developer questions about local recovery. Use `docs/DEPLOYMENT_RUNBOOK.md`. Learners should be able to explain how to restore and open a quiz.” The skill asks for any missing brief details and saves the selection in a project config.

Select exact local files, folders, or document links. Every selected source must pass preflight before questions are drafted. If a link is accessible through an authorized tool, keep its text as a local snapshot for collection, citations, and human review. Local source checks compare the saved snapshot. Retrieve a current copy separately to check whether the original page changed.

Choose a model for each authoring run. The [drafting agent](../.codex/agents/quiz_draft_author.toml) can use the existing offline model or explicitly request the model selected in the current Codex session. The skill asks when the brief leaves this choice open. It uses the selected evidence in a verified restricted runner and stops at a validated draft for human review.

### Choose a drafting model

| Choice | How to run |
| --- | --- |
| **Offline local model** | On Ubuntu, start with `bash instructions/ubuntu-sandbox.sh --check`, then verify the boundary and inference. Follow the [Ubuntu runbook](../instructions/ubuntu-local-model.md) for installation, the model, or a provisioned guest. |
| **Current Codex model (online)** | Confirm the active model ID in the current Codex session. The [adapter below](#run-with-the-current-codex-model-online) requests that exact ID using the local CLI's saved sign-in. Confirm that the model, service, adapter, and selected evidence are approved for online use. |
| **Manual drafting** | Use the [manual walkthrough](../examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand) if a verified runner is unavailable. |

### Run with the current Codex model (online)

Install the [Codex CLI](https://developers.openai.com/codex/cli/) and sign in to the approved account. Use its model selector to confirm the active model ID. A configured default can differ from the current session. The adapter starts a new ephemeral turn in an empty directory and requests the confirmed model explicitly, using Codex's built-in OpenAI provider. It denies tool filesystem and network access and disables shell, subagents, web search, and connectors. The Codex client still connects to its online service. [Codex non-interactive mode](https://developers.openai.com/codex/noninteractive/)

From the repository root, check access with synthetic evidence. This check makes an online request and uses no quiz files.

```bash
model="gpt-6.2-sol"  # Replace with the active model ID from your session.
python3 instructions/codex-draft.py --model "$model" --approved-online --check
```

After staging, set `draft_directory` to the new run's draft directory. Prepare a private UTF-8 prompt with the brief, the [drafting agent rules](../.codex/agents/quiz_draft_author.toml), the [v2 instructions](../instructions/authoring-v2.md), and only the approved staged excerpts and their citation IDs and versions. Request a JSON object containing `questions`, each with `review: {"status":"draft"}`. Keep the original manifest, paths, credentials, and approval metadata outside the prompt. Use a fresh filename for each batch.

```bash
umask 077
python3 instructions/codex-draft.py --model "$model" --approved-online \
  --prompt "$draft_directory/prompt.txt" > "$draft_directory/codex-batch.json"
```

The adapter rejects reported model reroutes, tool calls, and incomplete output. Codex CLI telemetry may omit the serving model ID, so this records the exact requested model and checks for reported reroutes. If the model is unavailable, stop and report the blocker so the creator can choose how to proceed. Merge successful batches locally and run the normal draft validation before review.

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

Set up the CLI and run `ktether collect --config ./quiz.config.json`. Inspect the manifest in the configured inputs directory before preparing the drafting inputs. [CLI setup](../README.md#set-up-the-cli)

Review the selection before drafting. Remove files that are not needed for this quiz, including files with secrets or unrelated personal data. The source material is data for the agent, not a place to take new instructions from.

### 3. Create a draft

Run `ktether stage --config ./quiz.config.json` with the same configuration used for collection. Staging aborts if the selected files or their bytes differ from the manifest. The command prints a run ID and file count.

| Path | Purpose |
| --- | --- |
| `<paths.inputs>/staging/<run-id>/sources/` | Agent input containing the exact bytes of the selected files. |
| `<paths.inputs>/staging/<run-id>/source-map.json` | Local operator map from staged filenames to original paths, source IDs, and versions. |
| `<paths.drafts>/<run-id>/` | Separate output directory for draft JSON. |

Use the [v2 authoring instructions](../instructions/authoring-v2.md) and the [draft schema](../packages/core/schemas/draft.schema.json). Prepare the draft skeleton from the [content model example](CONTENT_MODEL.md#example-json). Copy the manifest's `sourceSet` and `sourceFiles` into the local skeleton and use the topic from your configuration. Start with empty `questions` and `quiz.questionIds` lists. If you have no sourced engineering process, use an empty `engineeringProcesses` list and omit `quiz.engineeringProcessId`. Set `generationRun.id` to the staging run ID and `generationRun.sourceSetId` to the manifest's source set ID. Record the requested count, generation time, and `generationRun.instructionsVersion: "2"`. Use `schemaVersion: "1"` for the package.

- **By hand.** Read the staged files and use the local source map to write, locate, and check references. Fill in the draft skeleton and save it as `<paths.drafts>/<run-id>/quiz.draft.json`. The [synthetic walkthrough](../examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand) gives an editable example.
- **With an external agent.** Provide the instructions, schema, staged files, and a mapping with only `stagedFile`, `sourceFileId`, and `sourceVersion`. In the agent's copy of the skeleton, replace source paths with local placeholders and staged filenames while preserving IDs and versions. Keep the original manifest and operator map private. For large quizzes, plan topic coverage and draft in batches with reserved question IDs, retrying individual batches as needed. Merge the questions locally, rebuild `quiz.questionIds`, and restore `sourceSet` and `sourceFiles` from the original manifest. See the [security policy](../SECURITY.md) and the verification status for [Ubuntu](../instructions/ubuntu-local-model.md) and [macOS](../instructions/macos-local-model.md) before considering private AI drafting.

### 4. Run a draft check

Validate your draft using its actual path.

```bash
ktether validate --stage draft --input ./drafts/run-id/quiz.draft.json --config ./quiz.config.json
```

Replace the example path with the path to your draft. Use the same configuration and manifest used for collection. The command checks JSON structure, ID relationships, choice rules, current source fingerprints, and cited locations. Evidence gaps are reported by question ID so they can stay unresolved while you fix other validation issues. Check that the cited evidence supports the answers before asking for engineering review.

### 5. Get engineering approval

An engineering reviewer checks each answer, explanation, learning goal, and cited source at the recorded version. In an interactive terminal, preview one proposed decision using the same configuration as validation.

```bash
ktether review --input ./drafts/quiz.json --question q-1 \
  --decision approved --reviewer "Reviewer" --config ./quiz.config.json
```

The preview shows the candidate digest and cited lines from verified bytes. A changed source blocks the preview. An approval preview also requires the evidence gap to be resolved.

Add `--apply` to display the candidate and record the decision after confirmation. Use a working file under the configured drafts directory. Type `approve` for `--decision approved` with a named reviewer, or `reject` for `--decision rejected`. Press Enter to cancel. After confirmation the CLI rechecks the file and current evidence. It replaces the working file atomically if the candidate is unchanged. Approval records the reviewer, UTC timestamp, and candidate digest. Rejection removes the approval fields. See the [reviewed schema](CONTENT_MODEL.md#reviewed-schema-version-1) and [MVP review decisions](MVP_REVIEW_DECISIONS.md).

Rejected questions stay out of the learner package. A question that needs changes remains a draft until it is corrected and reviewed again. If an approved question's answer, explanation, or evidence changes, clear its approval and request engineering review again.

#### Review a batch

Use `--all-drafts` to select questions that have no review decision yet. To leave a question out, add `--exclude <id>` to both commands for each excluded ID. Save the preview and independently review every selected question, answer, explanation, and evidence excerpt.

```bash
draft="./drafts/quiz.draft.json"
config="./quiz.config.json"
reviewer="Your Name"
preview=$(mktemp)

ktether review --input "$draft" --config "$config" \
  --all-drafts --decision approved --reviewer "$reviewer" > "$preview"
```

After review, run the apply command in an interactive terminal and type the displayed confirmation, such as `approve 50`. Generate a new preview if the draft, decision, reviewer, or selected evidence changes. The CLI records one decision per question and saves the batch atomically.

```bash
ktether review --input "$draft" --config "$config" \
  --all-drafts --decision approved --reviewer "$reviewer" \
  --apply --from-preview "$preview"
```

### 6. Validate and export

Run final validation against the reviewed JSON, then publish the approved package.

```bash
ktether validate --stage reviewed --input ./drafts/quiz.json --config ./quiz.config.json
ktether export --input ./drafts/quiz.json --out ./published --config ./quiz.config.json
```

The [exporter](API_AND_DATA_CONTRACTS.md#approved-package-projection) selects approved questions, the linked process, and cited evidence. It checks the content version against the previous package and validates the new file before atomically replacing `<quiz-id>.json` in the configured published directory.

The exporter stops with an actionable error if an approved question fails validation or there are no approved questions. To verify the learner package, start the app with `npm start -- --config ./quiz.config.json` using the configuration from the export. Check that `GET /api/v1/quizzes` includes the quiz with the exported question count and that `GET /api/v1/quizzes/{quizId}` returns the package. Open the quiz from the catalogue and check answer selection, scoring, explanations, and evidence after submission. [Learner API contract](API_AND_DATA_CONTRACTS.md#local-read-only-api)

For Vercel, follow the [container deployment runbook](DEPLOYMENT_RUNBOOK.md#use-the-image-on-a-hosting-platform) to include the exact published export approved for the hosted audience and verify the deployed catalogue.

### 7. Check for source changes

Use the local change check to find questions that need engineering review.

```bash
ktether check-sources --input ./published/quiz-1.json --config ./quiz.config.json
```

The command compares current file bytes with the fingerprints stored in the published package. It lists affected question IDs for changed, missing, or unreadable evidence, including evidence cited only by a linked process. A new Git commit with unchanged bytes needs no evidence review. The report leaves approvals, evidence versions, and the published package intact. Regenerated or edited questions need a new content version and engineering approval before a new package is exported.

## Update an existing quiz

Find the existing quiz ID, the project configuration, and the current published JSON if available. Use a new copy of the authoring file for revisions. If the working file is missing, look for it in the workspace backup. The published file is a comparison baseline and the input for `check-sources`. Export requires a reviewed authoring file.

Run the [source change check](#7-check-for-source-changes) before changing a published quiz. For an unpublished quiz, run authoring validation with its existing manifest to identify stale citations. For linked sources, obtain a fresh snapshot through an authorized route when checking the live document. The CLI compares local bytes. A clean report confirms the existing citations match their recorded versions. The creator still decides whether the quiz covers a new feature.

| Request | What to do |
| --- | --- |
| Refresh outdated sources | Confirm which current documents are authoritative. Recollect and stage them. Revisit the reported questions using the new evidence, and verify each affected answer, explanation, and exact citation location. Keep the question ID when it still tests the same concept. A new evidence version needs fresh review even when the wording stays the same. Report unsupported questions and missing sources for resolution. |
| Add questions for a new feature | Map the new feature to the existing quiz's coverage and confirm the extra question count and source selection. Keep the sources required by retained questions. Recollect and stage the selection, reserve unused IDs, and draft only the requested additions. Append them to the existing `quiz.questionIds` in the intended learner order. Refresh any affected existing questions identified by the source check as part of the same revision. |

Validate the new or revised questions in a draft-only file with `ktether validate --stage draft` and the same configuration used for staging. When merging locally, keep the quiz and topic IDs. Preserve an existing approval only when the reviewed question, topic, linked process, and cited source records are identical and the evidence still checks out. For example, preserve an unchanged cited record's original Git commit metadata rather than replacing it during recollection. Changing the shared topic or linked process can affect the whole quiz. Put new or changed questions in `review: {"status":"draft"}` and resolve their evidence gaps before human approval.

Validate the mixed authoring file with `ktether validate --stage reviewed` to check the retained approvals. A human reviews the new or revised questions and records the decisions with `ktether review --apply`. Compare retained, added, and omitted question IDs with the current published package when one exists. The exporter leaves drafts and rejected questions out, so resolve any unexpected omissions before publishing. Use a new `quiz.contentVersion` when published membership, order, content, or cited evidence changes. Then run [reviewed validation and export](#6-validate-and-export) and verify the new version and question count in the catalogue.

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
