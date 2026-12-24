# Contributing to Ktether

Ktether is a local engineering quiz app. You can make the first contribution with built-in synthetic sources and ordinary command-line tools. No private documents, AI credentials, or model subscription are needed.

## Set up a checkout

Use a clean checkout of the trusted source with Git, Node.js 26.15.1, npm 11.21.3, and Python 3. From the repository root, verify your versions and install the locked dependencies.

```bash
git --version
node --version
npm --version
npm ci
npm run build
export PATH="$PWD/bin:$PATH"
ktether --help
```

The [installation runbook](docs/DEPLOYMENT_RUNBOOK.md#install-from-a-clean-checkout) covers the runtime setup and records which environments have been exercised. If you want to see the app first, run `npm run demo`, open the printed loopback URL, and press Ctrl+C to stop it.

## Find the right workspace

- `bin/ktether` owns argument parsing and help for the Python CLI.
- `packages/core` owns the versioned draft, reviewed, and published schemas, shared validation, and scoring.
- `packages/cli` owns collection, staging, review, export, and source-change checks.
- `apps/server` serves browser assets and validated published packages on loopback. `apps/web` owns the learner experience.
- `examples/` and `tests/` hold synthetic material and regression checks. Read the [project instructions](AGENTS.md) and [architecture](ARCHITECTURE.md) before changing behavior.

Follow the existing TypeScript conventions in the owning workspace and reuse shared validation and diagnostic types.

## First contribution — add a synthetic handoff question

The [retry runbook](examples/retry-runbook/sources/markdown/retry-runbook.md#retry-handoff) says the handoff includes the previous attempt ID and the recorded failure. Add a question about the recorded failure to the handoff draft fixture.

1. In [the fixture generator](examples/retry-runbook/content.mjs), find `handoffDraft`. In that draft's `generationRun`, set `requestedQuestionCount` to `2`. Append the following object after `handoff-q-1` in the array passed to `withQuestions`, separating the two objects with a comma. That helper records both IDs in `quiz.questionIds`.

   ```js
   {
     id: "handoff-q-2",
     quizId: handoffQuiz.id,
     prompt: "What should accompany the previous attempt ID in a retry handoff?",
     type: "single_answer",
     choices: [
       { id: "a", text: "The recorded failure" },
       { id: "b", text: "The retry limit from the policy" },
     ],
     correctChoiceIds: ["a"],
     explanation: "The Retry handoff section asks for the previous attempt ID and the recorded failure.",
     sourceRefs: [reference(runbook, { heading: "Retry handoff" })],
     review: { status: "draft" },
   },
   ```

2. In [the fixture tests](tests/retry-runbook-fixtures.test.ts), add this assertion to the test named `keeps conflicting and rejected candidates out of the published quiz`, after the existing assertion about the handoff topic.

   ```ts
   expect(handoff.quiz.questionIds).toEqual(["handoff-q-1", "handoff-q-2"]);
   expect(handoff.questions[1]).toMatchObject({
     id: "handoff-q-2",
     review: { status: "draft" },
     sourceRefs: [{ sourceFileId: "retry-runbook", heading: "Retry handoff" }],
   });
   ```

3. Generate the temporary fixture and run the real draft validator from the repository root.

   ```bash
   fixture_dir=$(node examples/retry-runbook/create-fixtures.mjs)
   ktether validate --stage draft \
     --input "$fixture_dir/drafts/handoff.draft.json" \
     --config "$fixture_dir/quiz.config.json"
   npm test -- tests/retry-runbook-fixtures.test.ts
   npm run check
   ```

   Expect `[draft] Validation passed.` and passing fixture tests. Use the fixture's supplied source manifest so the references resolve to the copied evidence. The generated JSON contains machine-specific paths. Keep it in the temporary workspace, and include only the generator and test edits in a contribution. Leave the new question in draft for engineering review.

## Preserve compatibility

- Keep `schemaVersion: "1"` for compatible additions. If you introduce an optional field, verify that existing version 1 documents still validate and produce the same behavior. Update affected types, schemas, fixtures, and contract docs together.
- A change to required fields, existing semantics, or answer scoring needs a new schema version and coordinated validator and reader changes. A quiz content revision uses `quiz.contentVersion`. Keep unchanged question IDs stable, and get a new engineering review for changed approved content before export. [Version and compatibility rules](docs/API_AND_DATA_CONTRACTS.md#version-and-compatibility-rules)
- Keep drafts, reviewed working files, and published packages in their respective stages. The browser loads only approved published packages. Reuse core validation and scoring when changing a caller. [Review safeguards](ARCHITECTURE.md#review-safeguards)

## Prepare your pull request

- Use the [bug report](.github/ISSUE_TEMPLATE/bug-report.yml) or [feature request](.github/ISSUE_TEMPLATE/feature-request.yml) form for issues, and the [pull request template](.github/pull_request_template.md) for changes.
- Keep the diff scoped to one change. Describe the problem, the change, and the verification commands with their results. Link the matching issue or MVP task when one exists.
- Include a synthetic reproduction or fixture for behavior changes. State any schema or API compatibility impact and update the affected docs.
- Run `npm run check` from the repository root. For learner-facing changes, install Chromium with `npx playwright install chromium` and run `npm run test:e2e`. On Ubuntu, add `--with-deps` if browser system libraries are missing. Include the platform and note any checks you could not run. [Developer checks](README.md#run-the-developer-checks)
- Keep credentials, private sources, generated files with local paths, and real pilot data out of the diff and PR description. Follow the [security reporting policy](SECURITY.md#reporting-vulnerabilities) for suspected vulnerabilities.
