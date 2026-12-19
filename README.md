# Quiz

Design for a local engineering quiz MVP: selected Git and Markdown sources → AI-assisted draft → engineering review → validated JSON package → browser quiz.

The TypeScript workspace scaffold, developer checks, and version 1 draft, reviewed, and published schemas are available. The quiz application is planned.

- [MVP scope](docs/MVP_SCOPE.md)
- [MVP task backlog](docs/MVP_TASKS.md)
- [Architecture](ARCHITECTURE.md)
- [Content model](docs/CONTENT_MODEL.md)
- [API and data contracts](docs/API_AND_DATA_CONTRACTS.md)
- [Resolved architecture and pilot decisions](docs/MVP_REVIEW_DECISIONS.md)
- [MVP delivery and adoption plan](docs/MVP_DELIVERY_PLAN.md)
- [Content generation workflow](docs/CONTENT_GENERATION_WORKFLOW.md)
- [Agent instructions](AGENTS.md)
- [Security policy and AI use](SECURITY.md)
- [Security and data handling](docs/SECURITY_AND_DATA_HANDLING.md)
- [Deployment design runbook](docs/DEPLOYMENT_RUNBOOK.md)
- [Test plan](docs/TEST_PLAN.md)

The [synthetic quiz library](examples/synthetic-topics/README.md) covers retry procedure, deployment rollback, and incident handoff. The [retry-runbook example](examples/retry-runbook/README.md) also provides invalid contract fixtures.

The selected implementation uses TypeScript, Node.js 26 LTS, npm workspaces, a local Fastify server, and React. Ubuntu 24.04 and macOS 14+ are initial release targets, subject to the documented acceptance checks. The delivery plan defines commands that still need implementation; they are not a working quickstart yet.

The open-source ambition is 10,000 GitHub stars. The first delivery goal is a credential-free demo followed by a three-team pilot. Portable learner bundles follow the local MVP to support wider adoption.

- [UI reference gallery and prototype](assets/ui-reference/index.html)

## Run the developer checks

Use Node.js 26.15.1 and npm 11.21.3, as pinned in [package.json](package.json). Git is required for the synthetic fixture tests. From the repository root, install the locked dependencies and run the shared check after each implementation change.

```bash
npm ci
npm run check
```

`npm run check` runs lint, the workspace build, type checking, and Vitest. After the workspace builds exist, run the stages individually with `npm run lint`, `npm run build`, `npm run typecheck`, and `npm test`. Type checking covers all four workspaces and the test suite. Vitest separately verifies that the intentionally invalid TypeScript fixture fails. Use `npm run build --workspace @quiz/core` to compile core by itself.

To run the production browser acceptance tests, install Chromium and run the suite from the repository root.

```bash
npx playwright install chromium
npm run test:e2e
```

The suite builds the app and starts isolated loopback servers with synthetic packages. Desktop and narrow screenshots are written to `test-results/`.

## Start the local server

To try the offline demo, run `npm ci` once, then run `npm run demo` with Git available. The demo builds the app, validates and publishes all three synthetic quizzes, and prints its loopback URL. Open that URL to practise both question types. No model credentials are required. Press Ctrl+C to stop the server and remove its temporary workspace. If port 4317 is busy, run `npm run demo -- --port 4318`.

From the repository root, build the workspaces and start the production server.

```bash
npm run build
npm start
```

Open `http://127.0.0.1:4317` to see **Practice quizzes**. Press Ctrl+C to stop the server. If the port is busy, choose another with `npm start -- --published ./published --port 4318`.
Use the `127.0.0.1` address and port printed at startup for both the browser and API.

The server validates packages in `./published` at startup and on each quiz API request. Use `--published` to select another directory. The server reports unreadable files, invalid packages, and duplicate quiz IDs in the terminal. A new request sees completed exports and withdrawals without a server restart.

Select **Start quiz** to load the approved package into the browser. Choose one option on single-answer questions or select all that apply on multiple-answer questions. **Previous** and **Next** preserve choices during the open attempt. On the last question, select **Submit quiz** to review the unanswered count before confirming. **Quiz results** shows the score, selected and correct answers, explanations, and recorded source locations. **Try again** starts a fresh attempt with the currently published package. The attempt stays in the current tab and source freshness is unchecked.

Open `http://127.0.0.1:4317/api/v1/quizzes` to view the JSON catalogue. It returns `[]` when there are no valid published packages. Append a quiz ID from the catalogue to the URL to retrieve its approved package.

## Collect and stage sources, then validate quiz JSON

After building the workspaces, use the root scripts to see available commands or validate a draft.

```bash
npm run --silent quiz -- --help
fixture_dir=$(node examples/retry-runbook/create-fixtures.mjs)
npm run --silent validate -- --stage draft --input "$fixture_dir/drafts/retry.draft.json" --config "$fixture_dir/quiz.config.json"
npm run --silent collect -- --config "$fixture_dir/quiz.config.json"
npm run --silent stage -- --config "$fixture_dir/quiz.config.json"
```

Collection writes `source-manifest.json` under the configured inputs directory. Staging checks the current selection against that manifest, copies the matching bytes into a run-specific input directory, and creates a separate directory for drafts. See the [generation workflow](docs/CONTENT_GENERATION_WORKFLOW.md#3-create-a-draft) for the run layout.

Follow the [v1 authoring instructions](instructions/authoring-v1.md) to write a draft by hand or with an external agent. Try the [manual walkthrough](examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand) with synthetic evidence.

Draft validation checks cited evidence and reports unresolved questions. Reviewed validation checks recorded approvals and rereads the evidence for approved questions and their linked process. The draft fixture uses its prebuilt manifest, so validate it before running a fresh collection. See the [CLI command contract](docs/MVP_DELIVERY_PLAN.md#command-contract).

## Back up a workspace

After every successful export and before upgrading the application, run the backup command with an existing approved destination outside the project and its source roots.

```bash
npm run backup -- --config ./quiz.config.json --destination /approved-backup/quiz
```

The command prints the snapshot ID and keeps the five newest verified snapshots for this project at that destination. If your organization requires a different count, pass it with `--retain` each time. Each snapshot includes a SHA-256 manifest, the selected quiz working files, and copies of selected standalone Markdown. See the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md#backup) for the snapshot layout and failure handling.

## Restore a workspace

After building, select a finalized snapshot and a new or empty destination with an existing parent directory.

```bash
npm run restore -- --snapshot /approved-backup/quiz/snapshot-id --destination ./restored-quiz
npm start -- --published ./restored-quiz/published
```

Restore verifies the snapshot before writing the workspace. Standalone Markdown copies go under `restored-quiz/recovery/`. The server can load approved packages while the original sources are offline. If you configured a different published directory, use its restored path with `--published`. See the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md#restore) for the recovery steps.

## Develop with Codex

From a Codex session opened at the repository root, use the [quiz-mvp-dev skill](.agents/skills/quiz-mvp-dev/SKILL.md) directly or ask Codex to delegate a scoped task to the [quiz_mvp_dev agent](.codex/agents/quiz_mvp_dev.toml).

```text
Use $quiz-mvp-dev to implement MVP-017 and verify its definition of done.
```

```text
Delegate MVP-017 to quiz_mvp_dev and report its changes and check results.
```
