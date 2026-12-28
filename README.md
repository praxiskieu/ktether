# Ktether

Ktether turns selected Git and Markdown sources into evidence-backed quizzes for engineering teams. Draft questions by hand or with optional AI, then review and publish them for local browser practice.

- **Learn from your docs** — practise by topic with instant feedback or take a timed exam. Explanations include recorded source locations.
- **Review before publishing** — validate drafts and require human approval for each published question.
- **Keep quizzes current** — find questions affected when source files change.

## Quick start

From the repository root, use Git and Node.js 26.15.1 with npm 11.21.3.

```bash
npm ci
npm run demo
```

Open the local URL printed in the terminal. The demo includes three synthetic quizzes and runs without AI credentials. [Demo walkthrough and screenshots](assets/demo/README.md)

## Set up the CLI

Install Python 3, then run the following from the repository root after `npm ci`.

```bash
npm run build
export PATH="$PWD/bin:$PATH"
ktether --help
```

Follow the [authoring guide](docs/CONTENT_GENERATION_WORKFLOW.md) to collect sources, validate drafts, review questions, and publish your own quizzes. The [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md) covers running the learner app locally or in Docker, backup, and restore.

## Run the developer checks

With the dependencies installed, run `npm run check` from the repository root. See the [test plan](docs/TEST_PLAN.md#learner-journey-and-api-tests) for browser tests.

## Contribute

See the [contributor guide](CONTRIBUTING.md) for a first contribution and the [architecture](ARCHITECTURE.md) for how the project fits together. For vulnerability reporting, follow the [security policy](SECURITY.md).

## License

[MIT](LICENSE) · [Project notice](NOTICE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
