# Quiz

Design for a local engineering quiz MVP: selected Git and Markdown sources → AI-assisted draft → engineering review → validated JSON package → browser quiz.

The TypeScript workspace scaffold is available for development. The application, JSON Schemas, and test commands are planned.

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

Start implementation with one synthetic source set and both question types. Confirm the same-machine pilot workflow before adding deployment or account features.

The selected implementation uses TypeScript, Node.js 26 LTS, npm workspaces, a local Fastify server, and React. Ubuntu 24.04 and macOS 14+ are initial release targets, subject to the documented acceptance checks. The delivery plan defines commands that still need implementation; they are not a working quickstart yet.

The open-source ambition is 10,000 GitHub stars. The first delivery goal is a credential-free demo followed by a three-team pilot. Portable learner bundles follow the local MVP to support wider adoption.

- [UI reference gallery and prototype](assets/ui-reference/index.html)

## Build the workspace scaffold

Use Node.js 26.15.1 and npm 11.21.3, as pinned in [package.json](package.json). From the repository root, install the locked dependencies and compile the four workspace entry points.

```bash
npm ci
npm run build --workspaces
```

Use `npm run build --workspace @quiz/core` to compile the shared package by itself. Each workspace emits to its own `dist/` directory.

## Develop with Codex

From a Codex session opened at the repository root, use the [quiz-mvp-dev skill](.agents/skills/quiz-mvp-dev/SKILL.md) directly or ask Codex to delegate a scoped task to the [quiz_mvp_dev agent](.codex/agents/quiz_mvp_dev.toml).

```text
Use $quiz-mvp-dev to implement MVP-002 and verify its definition of done.
```

```text
Delegate MVP-002 to quiz_mvp_dev and report its changes and check results.
```
