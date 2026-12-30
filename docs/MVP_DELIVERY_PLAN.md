# MVP delivery plan

## Product and adoption goal

Build an open-source quiz platform for engineering knowledge: turn selected repository documents into evidence-backed practice questions, review them, and find the questions affected when documentation changes. The first install is local and requires neither accounts nor a model subscription. AI drafting is optional; manually authored schema-valid questions follow the same review gate.

Ten thousand GitHub stars is a long-term visibility ambition, not a release gate, usage forecast, or promised outcome. The differentiating demonstration is a reviewed quiz whose affected questions are identified after a source edit. Prioritize repeat usage by engineering teams and outside contributions before adding infrastructure for hypothetical traffic.

## Selected architecture

Use a single repository with npm workspaces:

| Location | Responsibility |
| --- | --- |
| `packages/core` | Three JSON Schemas, shared TypeScript types, canonicalization, package validation, scoring, and error codes |
| `bin/ktether` | Python CLI, command help, and argument validation |
| `packages/cli` | Collection, authoring validation, manifest checks, candidate review digest, explicit review decisions, export, change reports, backup and restore |
| `apps/server` | Fastify, static production UI, two existing read-only API endpoints, package-only validation, loopback and host checks |
| `apps/web` | React/Vite quiz catalogue, question navigation, answer selection, submission, result, explanations, evidence-version notice |
| `examples/retry-runbook` and `examples/synthetic-topics` | Synthetic sources, regeneration, and published demo topics with both question types |
| `instructions` | Versioned provider-independent drafting instructions and restricted-input setup |

Keep collection and authoring modules out of the server runtime dependency graph. Do not expose review or filesystem mutation endpoints. Schema version 1 has no released consumers yet: finalize the contracts before tagging v0.1. Share validation code rather than maintaining parallel CLI and API rules.

Node.js 26 is listed as LTS in the [official release table](https://nodejs.org/en/about/previous-releases), checked 18 December 2026. Use npm 11 workspaces, Ajv, Fastify, React, Vite, Vitest, and Playwright. Exact compatible package versions are pinned when dependencies are installed, with the lockfile committed. CI installs with [`npm ci`](https://docs.npmjs.com/cli/v11/commands/npm-ci/). This document selects the stack; it does not claim dependency compatibility has already been tested.

The [Native CI workflow](../.github/workflows/native-ci.yml) runs on Ubuntu 24.04 x86-64 for pull requests, pushes to `main`, and manual runs. Workflow lint, CI shell lint, and the npm dependency audit run first. After they pass, the repository and learner image jobs run in parallel. The repository job uses the runtime pinned in `package.json`, reuses the build for Chromium, and exercises the [drafting sandbox boundary](../instructions/ubuntu-local-model.md#check-the-boundary-with-synthetic-sources). The image job checks the Dockerfile, builds the learner image, runs its smoke test, and scans it for vulnerabilities. macOS release verification uses the [native operator walkthrough](DEPLOYMENT_RUNBOOK.md#verification-status) and the [Lima VZ runbook](../instructions/macos-local-model.md#start-and-check-a-fresh-guest). Record the runner results and manual acceptance evidence before making OS release support claims.

## Command contract

Build the workspaces and add the checkout's `bin` directory to `PATH`. Run `ktether --help` to list commands or `ktether COMMAND --help` to see its options. The `quiz` alias opens the same command group. [CLI setup](../README.md#set-up-the-cli)

```bash
ktether --help
ktether collect --config ./quiz.config.json
ktether stage --config ./quiz.config.json
ktether review --input ./drafts/quiz.json --question q-1 --reviewer "Reviewer" --decision approved --config ./quiz.config.json
ktether review --input ./drafts/quiz.json --question q-1 --reviewer "Reviewer" --decision approved --config ./quiz.config.json --apply
ktether export --input ./drafts/quiz.json --out ./published --config ./quiz.config.json
ktether check-sources --input ./published/quiz-1.json --config ./quiz.config.json
```

Collection reads the configured selection and writes `source-manifest.json` under `paths.inputs`. Omit `--config` to use `quiz.config.json` in the current directory. The command prints file, byte, and skipped-entry counts. A failed collection or write preserves the previous manifest.

Staging uses the same configuration and reads the existing manifest. It checks the current selection and exact file bytes before creating a run, then prints the run ID and staged file count. The manifest remains unchanged. Review source changes and collect again if staging reports a mismatch.

```bash
ktether validate --stage draft --input ./drafts/quiz.json --config ./quiz.config.json
ktether validate --stage reviewed --input ./drafts/quiz.json --config ./quiz.config.json
```

Validation reads the requested UTF-8 JSON file and checks the package before opening sources. For cited evidence it uses the configuration and its existing source manifest. Omit `--config` to use `quiz.config.json` in the current directory. Draft validation checks all cited locations and prints unresolved question IDs as warnings. An evidence gap alone still returns exit code 0. Reviewed validation verifies approval digests and checks current bytes and locations for approved questions and their linked engineering process. A missing, changed, or invalid cited source returns exit code 1. A reviewed document with zero approvals can pass validation. Export requires approved content.

The `review` command previews one question in an interactive terminal. Choose `--decision approved` or `--decision rejected`. The preview includes the intended decision, candidate digest, learning context, source versions, and exact cited lines after verifying current evidence. To record the decision, add `--apply` and type the requested confirmation token. Approval requires `--reviewer`. The command rechecks the evidence and uses an atomic replacement of the working file under the configured drafts directory. Rejection clears the approval metadata. Cancelling leaves the file untouched and returns exit code 0.

Export publishes `<quiz-id>.json` under the configured `paths.published` directory. Omit `--out` to use that directory directly. If supplied, `--out` must identify the same directory. A quiz ID starts with an ASCII letter or digit and contains up to 120 letters, digits, periods, underscores, or hyphens. Export validates the previous package, checks the new content version and current evidence, then validates the serialized temporary package before replacing the published file. A failed export preserves the previous file. A successful export prompts the operator to run backup.

`check-sources` (also `check-source`) validates a published package and checks its recorded fingerprints against the currently configured selections. It reports changed, missing, and unreadable sources by ID with their affected question IDs, including questions linked through an engineering process. It returns 0 when all cited bytes match, 1 for any issue, and 2 for invalid command arguments. Omit `--config` to use `quiz.config.json` in the current directory.

Command results go to stdout, and warnings and errors go to stderr. Put `--json-logs` before a command to write stderr as JSON Lines. Diagnostics include `level`, `stage`, `code`, and a sanitized `message`. Completed commands also emit a `command_finished` event with the command name, exit code, and elapsed milliseconds. Review previews and confirmation prompts stay on stdout.

| Exit code | Meaning |
| --- | --- |
| `0` | Command succeeded or displayed help. |
| `1` | The operation or validation failed. |
| `2` | The command or its arguments were invalid. |

After `npm run build`, `npm start` serves the learner catalogue at `http://127.0.0.1:4317`. It uses an existing `./published` directory. On a fresh checkout where that directory is absent, it prepares the same temporary synthetic workspace as the demo. Pass `--config ./quiz.config.json` to use the project's published directory and port. Explicit `--published` or `--port` options override those settings. An explicit empty or missing published directory yields an empty catalogue. A busy port reports an error and suggests `--port`. Press Ctrl+C to close the server. See the [published-package index contract](API_AND_DATA_CONTRACTS.md#published-package-index).

Run `npx playwright install chromium` and `npm run test:e2e` to build the workspaces and exercise the production browser flow with synthetic packages.

After installing dependencies, run `npm run demo` to build the app, prepare an isolated synthetic workspace, and publish the three reviewed quizzes through the production exporter after validating them against the copied sources. The demo prints the loopback URL and removes its temporary workspace on shutdown. It runs offline and uses fixture review records labelled synthetic. Use `--port` to override port 4317.

After each successful export and before upgrading the application, create a backup with an operator-supplied destination. Use `--retain <count>` on each run if your organization requires a count other than five.

```bash
ktether backup --config ./quiz.config.json --destination /approved-backup/quiz
```

After building, restore a finalized snapshot to a new or empty destination with an existing parent directory.

```bash
ktether restore --snapshot /approved-backup/quiz/snapshot-id --destination ./restored-quiz
```

### Project configuration

`loadProjectConfig(path)` from `@quiz/cli` reads a UTF-8 JSON file, defaulting to `quiz.config.json` in the caller's working directory. It returns validated configuration or a structured failure at the `config` stage. The loader reads only the configuration file. It resolves paths lexically, and collection rechecks the actual filesystem and symlinks.

| Field | Configuration contract |
| --- | --- |
| `projectId` | Required nonblank project ID. |
| `sourceRoots` | Nonempty list of distinct IDs and absolute local paths. Roots can be inside or outside the project. |
| `selectedPaths` | Nonempty list of `{ rootId, path }` pairs. Each path is relative to its declared root and stays within it. Use `.` to select the root itself. |
| `topic` and `requestedQuestionCount` | A topic record from the shared content model and a positive integer count. |
| `paths` | Required `inputs`, `drafts`, and `published` directories. They resolve relative to the config file's directory and must stay beneath it. The directories cannot overlap. |
| `collectionConfig` | Optional extra extensions, each starting with a dot. The version 1 limits are fixed at 1 MiB per file, 200 files, and 20 MiB total. |
| `server.port` | Optional integer from 1 to 65535, defaulting to 4317. Used by `npm start -- --config <file>` and overridden by `--port`. The host is fixed to `127.0.0.1`. |

The collector uses `projectId` as `sourceSet.id` and loaded `sourceRoots` for manifest `sourceSet.roots` after checking and canonicalizing each root. Each loaded selection retains its `rootId` and normalized relative `path`, and exposes an `absolutePath` for manifest `sourceSet.selectedPaths`. Resolved collection settings become `sourceSet.collectionConfig`. The collector assigns each file record its root ID and root-relative path, then records fingerprints and Git metadata from the actual filesystem. Topic and requested count supply the generation inputs. See the [content model](CONTENT_MODEL.md) and [synthetic example](../examples/retry-runbook/README.md).

Export filters draft and rejected records and validates the resulting package. Server loading applies package-only checks. Export fails if no approved questions remain. Ctrl+C stops the foreground server.

## Backup and restore contract

The operator must supply an approved backup destination; the application does not infer a safe external service. Store snapshots under that destination by UTC time and project ID, write to a temporary directory, then atomically finalize with a manifest of paths and SHA-256 hashes. Include configuration, source manifests, versioned instructions, drafts/reviews, published packages, and explicitly selected standalone Markdown originals. Exclude credentials, agent histories, logs, and full Git repositories. Record the Git commits needed to restore repository evidence separately.

The finalized snapshot contains `snapshot-manifest.json`, `workspace/` for project files, and `recovery/root-N/` for selected standalone Markdown and MDX. `root-N` follows the one-based source root order in the saved configuration. Manifest version `"1"` records `snapshotId`, `projectId`, UTC `createdAt`, and a `files` list with snapshot-relative paths, prefixed SHA-256 hashes, and the source root ID for recovery files. `gitSources` records root IDs, root paths, root-relative file paths, and commits from the saved manifest and quiz documents. A null commit denotes an unborn repository.

After a verified snapshot is finalized, retention keeps the newest five verified snapshots by UTC creation time for the exact project ID at that destination. An explicit `--retain` value replaces five for that invocation. Incomplete, corrupt, linked, and unrelated entries do not count and are left in place. Backup failure before finalization leaves prior snapshots intact. If retention fails after finalization, the command reports the saved snapshot and a separate warning. The operator remains responsible for backing up the selected external destination.

Restore checks the manifest inventory and hashes before writing. Missing files, unexpected entries, symbolic links, and unsafe paths cause restore to fail. It stages verified files beside a new or empty destination and finalizes the workspace in one rename. Project files retain their relative paths and standalone source copies go under `recovery/` for explicit operator placement. The server can use restored packages without original sources; new authoring needs restored roots and fresh evidence validation. If paths are remapped, recompute the review candidate and obtain explicit review again.

## Delivery sequence and release gates

| Milestone | Concrete deliverable | Gate |
| --- | --- | --- |
| M1: Content core | Workspaces, schemas, fixtures, digest implementation, validation and scoring | Both question types round-trip; invalid IDs, evidence versions, and approval digests fail deterministically |
| M2: Authoring | Collector, source manifest, safe staged inputs, manual/provider-independent draft path, review, export, change check | Selected-file boundary passes; uncommitted edits block export; changed process evidence identifies dependent questions |
| M3: Learner | Local server, catalogue and complete accessible quiz flow | Browser tests pass; keyboard completion works; no source-reading route, cross-origin access, or attempt upload; open attempts retain their loaded version |
| M4: Try and operate | Credential-free demo, native OS CI, commands, backup/restore, installation guide | Fresh checkout on each supported OS completes demo and restore without maintainer help |
| M5: Pilot | Two-week, three-team trial defined in `MVP_REVIEW_DECISIONS.md` | Safety gates all pass; usability targets met or fixes retried and recorded |
| M6: Public v0.1 | Versioned release, LICENSE, CONTRIBUTING, SECURITY reporting route, issue/PR templates, changelog, short demonstration | All earlier gates pass; release owner verifies public samples have no private content and reporting route works |

The implementing maintainer owns M1–M4. The pilot coordinator and independent engineering reviewers own M5. The repository owner owns M6 and enables the chosen private vulnerability-reporting route before publishing SECURITY.md. Roles define responsibilities; this document does not invent people or claim settings are already enabled. Milestones are ordered by dependencies and do not imply an unverified calendar estimate.

## Adoption and platform roadmap

v0.1 serves engineering teams evaluating the workflow on one machine. Ship a screenshot and a short recording showing the demo, evidence review, source edit, and affected-question report. Explain the local/private-data boundary early. Provide three synthetic quiz topics and one end-to-end contributor task. Use GitHub issue forms for reproducible bugs and feature requests; follow [GitHub community-file guidance](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file). Publish only after the demo works; there is no authorization here to post announcements or contact others.

After the pilot, v0.2 prioritizes portable learner bundles because same-machine handoff limits independent team adoption. Design a distinct learner contract with relative display references and no machine-specific roots or reviewer personal data; validate integrity against the reviewed authoring package without mutating its digest. Specify import collision handling, schema versioning, and sensitivity review before implementation. Include a static synthetic web demo only after defining a browser-safe learner bundle. Do not publish private quiz content to a demo site.

Add browser-based authoring when at least three pilot teams show JSON editing is the main repeat-use blocker. Consider a GitHub Action for change reports after the CLI is stable and a separate permission/security design exists. Shared hosting, authentication, organization permissions, and persistent attempts require a separate architecture decision triggered by demonstrated multi-user demand. Ten thousand stars does not itself require a database or distributed services.

Track adoption through voluntary pilot follow-ups and public issues: independent successful installs, returning teams, new quizzes created after the first trial, external contributions merged, and response time to reproducible defects. No hidden telemetry. First adoption milestone: three pilot teams; next: ten independent teams with documented successful runs; then prioritize based on retention and contributor demand. Stars can be observed alongside those measures without a guaranteed date or count.

## Status

Architecture and pilot decisions are resolved here. M1 has a TypeScript workspace scaffold. See the [task backlog](MVP_TASKS.md) for completion evidence. Complete the synthetic flow through M4 before recruiting pilot users.
