# Deployment Runbook

## Purpose

This runbook describes how to set up, start, update, back up, and restore the quiz MVP on one machine. It follows `MVP_SCOPE.md`, `ARCHITECTURE.md`, `API_AND_DATA_CONTRACTS.md`, and `SECURITY_AND_DATA_HANDLING.md`.

This is a **deployment design runbook**, not a record of an installed application. TypeScript, Node.js 26 LTS, npm 11, Ubuntu 24.04/macOS 14+, and loopback port 4317 are selected in `MVP_DELIVERY_PLAN.md`. Its command contract must be implemented and exercised before this becomes an executable checklist.

## What runs on the machine

| Item | Purpose | Stored where |
| --- | --- | --- |
| Local Git repository and Markdown files | Original learning sources | Selected local paths outside or inside the project |
| Project application | Collector, validator, exporter, local server, browser assets | Installed project directory |
| Agent instructions and AI CLI | Create draft quiz JSON before use | Project instructions and the team's chosen AI tool |
| Local working content | Source manifest, draft JSON, reviewed JSON | Project `inputs/` and `drafts/` areas |
| Approved package | Only data served to the learner | Project `published/` area |

The source repository is already available locally through the team's normal Git process. The MVP does not fetch Git or Confluence with an application token. An AI CLI may use a remote model; check the team's permission to send selected sources to that model before running it.

## Environment setup

1. Install the project from a trusted local copy of its source or a trusted release. Record the application version. Install the runtime and dependencies listed by the implemented project. The selected `npm ci` and build command contract is in `MVP_DELIVERY_PLAN.md`; implementation must make it executable and verify it.
2. Make the chosen Git repository and Markdown files available on the same machine. Check that the current operating-system user can read the selected paths. Do not copy Git credentials into the project.
3. Prepare separate local areas for `inputs/`, `instructions/`, `drafts/`, and `published/`. Keep drafts and raw sources outside the directory served by the local server.
4. Configure the selected source paths, quiz topic, engineering audience, learning goal, and the local server address and port. Bind the server to `127.0.0.1` or another loopback address. Use default port 4317 or supply `--port` for an unused port; report a busy port rather than silently choosing another.
5. Set up an AI CLI approved by the team if new questions will be generated. Check its model endpoint and credential storage separately from the quiz server. The server needs no AI key.
6. Confirm that the local machine has enough space for the selected sources, drafts, packages, and a backup. No hardware size has been set for the MVP.

**Setup is complete when:** the application can read only the selected input paths, the server can read `published/`, and the browser can reach the local server address. The server must not listen on a network address accessible from another machine.

## Try the offline demo

With dependencies installed and Git available, run `npm run demo` and open the printed URL. Pick **Retry procedure**, **Deployment rollback**, or **Incident handoff**. Complete both question types and open the recorded evidence in **Quiz results**. The demo uses synthetic inputs and review records. Its temporary source files are available while it is running. Press Ctrl+C to stop the server and clean up the workspace.

## First local deployment

1. Select the local repository and Markdown files needed for one engineering quiz. Inspect the selection for secrets and unrelated private data.
2. Run the implemented **collect** command. Check the source manifest for file IDs, paths, SHA-256 file fingerprints and separate Git commits.
3. Use the team's AI CLI and `CONTENT_GENERATION_WORKFLOW.md` to create a draft JSON file. Do not put an AI key in the draft or project configuration file.
4. Run the implemented **draft validation** command. Fix invalid JSON, missing references, or unsupported answer choices.
5. Have an engineering reviewer check each question against the original files. They mark questions `approved` or `rejected` and record their name in the local JSON file. An edited approved question must be reviewed again.
6. Run the implemented **final validation and export** command. It writes one approved JSON package per quiz into `published/`. If validation fails, keep the last valid package and fix the reported question IDs. After a successful export, [back up the workspace](#backup).
7. Run `npm run build` and then `npm start -- --published ./published --port 4317`. Open `http://127.0.0.1:4317` in a browser. Press Ctrl+C to stop the server.
8. On **Practice quizzes**, confirm the expected title, context, learning goal, and approved question count. Select **Start quiz** and verify the first question matches the order in the approved package. Confirm that single-answer options replace each other and multiple-answer checkboxes toggle independently. If the quiz has several questions, navigate away and back to confirm that the selections are preserved.
9. Leave one question unanswered and select **Submit quiz** on the last question. Confirm the warning, then choose **Keep answering** or press Escape to check that selections and focus are preserved. Open the dialog again and confirm that submission locks the attempt.
10. Check the score on **Quiz results**. Expand a correct question and verify that an incorrect question starts expanded. Compare the shown choices, explanation, source path, location, and recorded version with the approved package.
11. For JSON verification, open `http://127.0.0.1:4317/api/v1/quizzes` to check the catalogue, then append the quiz ID to check its approved package. Use the configured port if it differs from 4317.

Check the server terminal for published-package diagnostics. Submission runs in the browser and stores the result in memory. Evidence shows the version recorded during review, with freshness unchecked. There is no account, remote deployment, server-side attempt store, or database in the MVP.

## Loading an updated content package

1. Run the local source change check. Record which approved question IDs cite changed files.
2. Ask the engineering team to review affected questions. If a question's answer, explanation, or evidence is edited, clear its prior approval. Use a new quiz `contentVersion` for changed quiz content.
3. Run final validation and export again. After a successful export, [back up the workspace](#backup).
4. Request the catalogue and quiz detail again. Confirm that the API returns the new `contentVersion` and expected question IDs without restarting the server. An open attempt uses the package loaded when that attempt started.

If the new package is invalid, do not replace the previous valid package. If the original source file is missing, restore the file or correct its reference and get engineering review before exporting a new package.

## Upgrading the application

Run the [backup command](#backup) with the currently installed version before changing the application or its dependencies. Confirm that the command reports a finalized snapshot ID and record it with the current application version. After upgrading, run the local operations checks in the [test plan](TEST_PLAN.md).

## Backup

**Backup destination:** a required operator-supplied approved directory on a separate device or managed backup volume, outside the project and original source roots. The destination is an environment value, not an unresolved architecture choice. Keep the backup separate from the working project directory so a local project folder failure does not also remove the backup. Check the organization's rules before placing internal quiz content on any shared or external drive.

Let collection, review, and export finish before creating a backup. Build the workspace and run the command with an existing approved backup directory.

```bash
npm run build
npm run backup -- --config ./quiz.config.json --destination /approved-backup/quiz
```

The command reports the finalized snapshot ID. `snapshot-manifest.json` records its UTC creation time, project ID, file hashes, and recorded Git commits. `workspace/` preserves project-relative paths. Selected standalone Markdown goes under `recovery/root-N/` for operator placement.

| Back up | Why |
| --- | --- |
| Source selection configuration and source manifest | Keeps source IDs, paths, and recorded versions |
| Versioned agent instructions | Saves `instructions/authoring-vN.md` for existing drafts |
| Draft and reviewed JSON | Keeps named working files and other quiz-shaped JSON under the configured drafts directory |
| Approved JSON packages | Saves validated exports under the configured published directory |
| Local Markdown files maintained only on this machine | They cannot be recovered from a Git remote |

The application source can be reinstalled from its trusted release or repository if that copy is available. A Git repository can be obtained again through the normal Git process if its remote is still available; retain the commit recorded in the quiz references. Do not include AI keys, Git tokens, SSH private keys, credential stores, full agent prompts containing private data, or raw logs in the backup by default. Follow the organization's backup and device rules for private content.

After each successful backup, the command keeps the five newest verified snapshots for this project at the selected destination. It leaves other projects and incomplete or invalid snapshots in place. To apply an organization-required count, supply it on every run.

```bash
npm run backup -- --config ./quiz.config.json --destination /approved-backup/quiz --retain 10
```

If backup fails before finalization, earlier snapshots are preserved. If the command prints a snapshot ID and a retention warning, the backup succeeded and retention needs attention. Check destination access and the system clock before retrying. If the command reports a backup lock after an interrupted run, confirm that no backup for the project is running before clearing its stale lock. See the [backup and restore contract](MVP_DELIVERY_PLAN.md#backup-and-restore-contract).

## Restore

1. Stop the local server. Keep the damaged working directory separate until the restore is checked; do not overwrite the only usable copy blindly.
2. Reinstall the recorded compatible application version and its required runtime. Run the restore command with an approved, finalized snapshot and a new or empty workspace. Its parent directory must already exist.

   ```bash
   npm run build
   npm run restore -- --snapshot /approved-backup/quiz/snapshot-id --destination ./restored-quiz
   npm start -- --published ./restored-quiz/published
   ```

3. Use the restored configuration to identify the published directory if it differs from `published/`. Check the quiz list and complete an attempt in the browser. Confirm the expected content version and source reference display. The server validates published packages without opening original sources.
4. For authoring recovery, compare the saved standalone Markdown under `restored-quiz/recovery/root-N/` with the original locations and place the files explicitly. Use the team's normal Git access to obtain the commits recorded in the snapshot manifest. If source paths change, update the configuration and references, then get a new review. Run `npm run check-sources` and the source-aware validation before exporting a new revision.

## Common problems

| Symptom | Check | Action |
| --- | --- | --- |
| Browser cannot reach the app | Server running, configured port, loopback binding | Restart the local server using the implemented command; do not expose a network address to fix this. |
| No quiz in the list | `published/` contains a valid approved package | Validate and export; draft or rejected questions cannot create a learner quiz. |
| Package is rejected | JSON parsing, schema version, IDs, answers, review fields, references | Fix the reported IDs and export again. Keep the earlier valid package. |
| Source reference is broken | Local path, SHA-256 file fingerprint, heading or line location | Restore the source or have engineering review and update the reference. |
| Changed source is reported | Source version recorded in the quiz and current file | Review affected questions. A change report alone does not say that an answer is wrong. |
| Unexpected quiz version | API quiz summary and package `contentVersion` | Reload the browser; check that export finished and the server is loading `published/`. |

## Before this runbook can be executed

The implementation owner must implement and exercise the selected OS/runtime targets, command contract, `quiz.config.json` fields, backup/restore behavior, and port override defined in `MVP_DELIVERY_PLAN.md`. Then replace design language with tested installation instructions and recorded acceptance evidence.

## Review safeguards and implementation handoff

Follow [MVP review decisions](MVP_REVIEW_DECISIONS.md) for source selection, fingerprints, and approval digests. Before export, run source-aware validation and reject changed evidence or mismatched approval digests. On server startup and package reload, run package-only validation without source access. During restore, a package-only check can restore quiz availability before original sources return; source-aware checks must pass before a new export.

The OS, runtime, command names, default port, backup policy, same-machine handoff, and independent real-content pilot reviewer are selected in `MVP_DELIVERY_PLAN.md` and `MVP_REVIEW_DECISIONS.md`. Implementation and successful command execution remain delivery tasks. Do not treat this document as an executable setup guide until the synthetic example and native OS restore checks pass.
