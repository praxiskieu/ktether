# Ktether - KnowledgeTether

Local engineering quizzes from selected Git and Markdown sources, with optional AI drafting, engineering review, and browser practice.

The local application includes source collection, draft validation, review, export, browser practice, backup, and restore.

- [MVP scope](docs/MVP_SCOPE.md)
- [MVP task backlog](docs/MVP_TASKS.md)
- [Architecture](ARCHITECTURE.md)
- [Content model](docs/CONTENT_MODEL.md)
- [API and data contracts](docs/API_AND_DATA_CONTRACTS.md)
- [Resolved architecture and pilot decisions](docs/MVP_REVIEW_DECISIONS.md)
- [MVP delivery and adoption plan](docs/MVP_DELIVERY_PLAN.md)
- [Draft v0.1 changelog](CHANGELOG.md)
- [Content generation workflow](docs/CONTENT_GENERATION_WORKFLOW.md)
- [Agent instructions](AGENTS.md)
- [Security policy and AI use](SECURITY.md)
- [Security and data handling](docs/SECURITY_AND_DATA_HANDLING.md)
- [Installation and deployment runbook](docs/DEPLOYMENT_RUNBOOK.md)
- [Test plan](docs/TEST_PLAN.md)
- [Contributor guide and first contribution](CONTRIBUTING.md)

The [synthetic quiz library](examples/synthetic-topics/README.md) covers retry procedure, deployment rollback, and incident handoff. The [retry-runbook example](examples/retry-runbook/README.md) also provides invalid contract fixtures.

Ktether's project-authored code, documentation, and synthetic examples use the [MIT License](LICENSE). Keep the copyright and license notices when redistributing copies or substantial portions. See the [project notice](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md) for attribution.

The application uses TypeScript, Node.js 26 LTS, npm workspaces, a local Fastify server, and React. Ubuntu 24.04 and macOS 14+ are release targets. The [runbook records the environments exercised](docs/DEPLOYMENT_RUNBOOK.md#verification-status).

The open-source ambition is 10,000 GitHub stars. The first delivery goal is a credential-free demo followed by a three-team pilot. Portable learner bundles follow the local MVP to support wider adoption.

- [UI reference gallery and prototype](assets/ui-reference/index.html)

## Install and try the demo

![Ktether practice quiz catalogue with three synthetic topics](assets/demo/catalogue.png)

[Watch the synthetic demo](assets/demo/synthetic-demo.webm) or see the [screenshots and walkthrough](assets/demo/README.md).

Install Git and Node.js 26.15.1 with its bundled npm 11.21.3. Run these commands from the root of a clean checkout.

```bash
npm ci
npm run demo
```

Open the printed loopback URL. The demo publishes three synthetic quizzes and runs without an AI provider or credentials. Press Ctrl+C to stop the server and remove its temporary workspace. To practise the full operator workflow, follow the [installation walkthrough through restore](docs/DEPLOYMENT_RUNBOOK.md#exercise-installation-through-restore).

You can draft questions manually or use an optional AI tool with selected, staged evidence. For private material, use only a tool and model approved for those sources. A human reviewer checks the evidence before publication. The learner server runs on loopback and serves approved quiz packages and app assets. Original source documents stay outside the learner server. [Security policy](SECURITY.md)

## Run the developer checks

Use Node.js 26.15.1 and npm 11.21.3, as pinned in [package.json](package.json). Git and Python 3 are required for the synthetic CLI tests. From the repository root, install the locked dependencies and run the shared check after each implementation change.

```bash
npm ci
npm run check
```

`npm run check` runs lint, the workspace build, type checking, and Vitest. After the workspace builds exist, run the stages individually with `npm run lint`, `npm run build`, `npm run typecheck`, and `npm test`. Type checking covers all four workspaces and the test suite. Vitest separately verifies that the intentionally invalid TypeScript fixture fails. Use `npm run build --workspace @quiz/core` to compile core by itself.

To run the production browser acceptance tests, install Chromium and run the suite from the repository root. On Ubuntu, add `--with-deps` to install system dependencies as well.

```bash
npx playwright install chromium
npm run test:e2e
```

The suite builds the app and starts isolated loopback servers with synthetic packages. Desktop and narrow screenshots are written to `test-results/`.

## Start the local server

From the repository root, build the workspaces and start the production server.

```bash
npm run build
npm start
```

Open the printed loopback URL to see **Practice quizzes**. The default port is 4317. If it is busy, run `npm start -- --port 4318`. Press Ctrl+C to stop the server.
Use the `127.0.0.1` address and port printed at startup for both the browser and API.

On a fresh checkout with no `./published` directory, `npm start` prepares three synthetic quizzes and their original evidence in a temporary workspace. The files are available for the session and are removed on shutdown. Git is required for the synthetic workspace.

For your own quizzes, `npm start` uses an existing `./published` directory. Use `--config ./quiz.config.json` to use the project's published path and port, or override them with `--published` and `--port`. An explicitly selected empty or missing directory yields an empty catalogue. The server validates packages at startup and on each quiz API request, and reports invalid packages in the terminal.

**Practice all topics** starts immediately with up to 50 questions, distributed as evenly as availability allows. **Practice** on a topic row starts up to 50 questions from that topic. **Custom practice** opens the setup where you choose the total, select topics, and assign percentages that add up to 100%.

In **Practice**, choose an answer and select **Submit answer** to see the correct choices and explanation. Submit each answer to continue. After the last question, open the summary and select **Show questions** to revisit your answers.

Select **Exam** on a topic to start up to 50 questions immediately, or use **Start exam** to set a custom total and topic percentages. The countdown allows 42 seconds per question, or 35 minutes for 50 questions. You can flag questions and revisit them before selecting **Review and submit**. When time runs out, the app locks your answers and asks you to submit. **Exam results** shows your score and whether you reached 80%. **See details** opens the scrollable question review.

Both modes show recorded source locations and versions with the explanations. **Try again** resets your answers for the same loaded question set. **Home** reloads the published catalogue. The attempt stays in the current tab and source freshness is unchecked. [UI reference](assets/ui-reference/README.md)

Open `http://127.0.0.1:4317/api/v1/quizzes` to view the JSON catalogue. It returns `[]` when there are no valid published packages. Append a quiz ID from the catalogue to the URL to retrieve its approved package.

The learner app can also run in Docker. The root [Dockerfile](Dockerfile) includes the approved exports listed in [.dockerignore](.dockerignore). Mount your own folder of reviewed exports when you want to use different quizzes. See the [Docker runbook](docs/DEPLOYMENT_RUNBOOK.md#run-the-learner-app-in-docker) for local and hosted settings.

## Set up the CLI

Install Python 3 and make sure `python3` and the pinned Node.js version are on `PATH`. From the repository root, install the dependencies, build the workspaces, and add the checkout's `bin` directory to your shell's `PATH`.

```bash
npm ci
npm run build
export PATH="$PWD/bin:$PATH"
ktether --help
ktether review --help
```

Use `ktether COMMAND --help` for any command. Relative input, configuration, and destination paths resolve from your current directory. Commands with `--config` default to `./quiz.config.json`.

Use `--json-logs` before the command to emit diagnostics and completion status as JSON Lines on stderr. Command results stay on stdout, including batch review previews. Redirect stderr to keep a log.

```bash
ktether --json-logs collect --config ./quiz.config.json 2>collect.jsonl
```

## Collect and stage sources, then validate quiz JSON

To author from chat, invoke `$quiz-authoring` with an audience, topic, learning goal, question count, and the exact files, folders, or document links to use. The skill asks for missing details and checks every selected source before drafting. An invalid or inaccessible source stops the run. See the [chat intake workflow](docs/CONTENT_GENERATION_WORKFLOW.md#start-from-chat).

```bash
ktether collect --config ./quiz.config.json
ktether stage --config ./quiz.config.json
ktether validate --stage draft --input ./drafts/quiz.json --config ./quiz.config.json
```

Collection writes `source-manifest.json` under the configured inputs directory. Staging checks the selection against that manifest, copies the matching bytes into a run-specific input directory, and creates a drafts directory. [Generation workflow](docs/CONTENT_GENERATION_WORKFLOW.md#3-create-a-draft)

Choose the existing offline model or the [model selected in your current Codex session](docs/CONTENT_GENERATION_WORKFLOW.md#run-with-the-current-codex-model-online). For offline drafting on Ubuntu, run `bash instructions/ubuntu-sandbox.sh --check` as a regular user. See the [Ubuntu setup and verification guide](instructions/ubuntu-local-model.md) for the full synthetic check, host setup, and options without local admin access.

To draft by hand without Bubblewrap, follow the [current authoring instructions](instructions/authoring-v2.md) or try the [manual walkthrough](examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand) with synthetic evidence.

Use `--stage reviewed` to check reviewed content.

Draft validation checks cited evidence and reports unresolved questions. Reviewed validation checks recorded approvals and rereads the evidence for approved questions and their linked process. The [installation walkthrough](docs/DEPLOYMENT_RUNBOOK.md#collect-and-validate-a-draft) shows how to validate a synthetic draft against a freshly collected manifest.

## Review a batch of questions

Save a batch preview, then review every selected question, answer, explanation, and cited excerpt. The preview lists shared evidence once and links each question to its numbered excerpts. `--all-drafts` selects questions that have no decision yet. Repeat `--exclude <id>` for any questions you want to leave out, and pass the same exclusions to both commands.

```bash
draft="./drafts/quiz.draft.json"
config="./quiz.config.json"
reviewer="Your Name"
preview=$(mktemp)

ktether review --input "$draft" --config "$config" \
  --all-drafts --decision approved --reviewer "$reviewer" > "$preview"
```

Open the saved preview in your editor. When you have reviewed the selected questions, run the second command in your terminal and type the displayed confirmation, such as `approve 50`. If the draft, decision, reviewer, or selected evidence changed, generate a fresh preview before confirming. Ktether records the batch in one save with a separate approval for each question. Use the [single-question flow](docs/CONTENT_GENERATION_WORKFLOW.md#5-get-engineering-approval) for individual decisions.

```bash
ktether review --input "$draft" --config "$config" \
  --all-drafts --decision approved --reviewer "$reviewer" \
  --apply --from-preview "$preview"
```

After review, run `ktether export --input "$draft" --config "$config"` to publish the approved questions.

## Back up a workspace

After every successful export and before upgrading the application, run the backup command with an existing approved destination outside the project and its source roots.

```bash
ktether backup --config ./quiz.config.json --destination /approved-backup/quiz
```

The command prints the snapshot ID and keeps the five newest verified snapshots for this project at that destination. If your organization requires a different count, pass it with `--retain` each time. Each snapshot includes a SHA-256 manifest, the selected quiz working files, and copies of selected standalone Markdown. See the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md#backup) for the snapshot layout and failure handling.

## Restore a workspace

After building, select a finalized snapshot and a new or empty destination with an existing parent directory.

```bash
ktether restore --snapshot /approved-backup/quiz/snapshot-id --destination ./restored-quiz
npm start -- --published ./restored-quiz/published
```

Restore verifies the snapshot before writing the workspace. Standalone Markdown copies go under `restored-quiz/recovery/`. The server can load approved packages while the original sources are offline. If you configured a different published directory, use its restored path with `--published`. See the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md#restore) for the recovery steps.

## Develop with Codex

From a Codex session opened at the repository root, use the [quiz-dev skill](.agents/skills/quiz-dev/SKILL.md) directly or ask Codex to delegate a scoped task to the [quiz_mvp_dev agent](.codex/agents/quiz_mvp_dev.toml).

```text
Use $quiz-dev to implement MVP-017 and verify its definition of done.
```

```text
Delegate MVP-017 to quiz_mvp_dev and report its changes and check results.
```
