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

The [synthetic retry-runbook example](examples/retry-runbook/README.md) provides both question types, recorded evidence, and invalid contract fixtures.

The selected implementation uses TypeScript, Node.js 26 LTS, npm workspaces, a local Fastify server, and React. Ubuntu 24.04 and macOS 14+ are initial release targets, subject to the documented acceptance checks. The delivery plan defines commands that still need implementation; they are not a working quickstart yet.

The open-source ambition is 10,000 GitHub stars. The first delivery goal is a credential-free demo followed by a three-team pilot. Portable learner bundles follow the local MVP to support wider adoption.

- [UI reference gallery and prototype](assets/ui-reference/index.html)

## Run the developer checks

Use Node.js 26.15.1 and npm 11.21.3, as pinned in [package.json](package.json). Git is required for the synthetic fixture tests. From the repository root, install the locked dependencies and run the checks.

```bash
npm ci
npm run build
npm run typecheck
npm test
```

The build compiles core first, then CLI, server, and web. Each workspace emits to its own `dist/` directory. Use `npm run build --workspace @quiz/core` to compile core by itself. The type check covers all four workspaces without emitting files. Vitest checks the TypeScript configuration and the version 1 [draft](docs/CONTENT_MODEL.md#draft-schema-version-1), [reviewed](docs/CONTENT_MODEL.md#reviewed-schema-version-1), and [published](docs/API_AND_DATA_CONTRACTS.md#approved-package-format) schemas. Browser E2E, demo, authoring, and server commands remain planned.

## Develop with Codex

From a Codex session opened at the repository root, use the [quiz-mvp-dev skill](.agents/skills/quiz-mvp-dev/SKILL.md) directly or ask Codex to delegate a scoped task to the [quiz_mvp_dev agent](.codex/agents/quiz_mvp_dev.toml).

```text
Use $quiz-mvp-dev to implement MVP-008 and verify its definition of done.
```

```text
Delegate MVP-008 to quiz_mvp_dev and report its changes and check results.
```
