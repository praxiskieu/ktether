# Synthetic retry-runbook fixtures

Use `npm run demo` from the repository root to try the published quiz. The demo computes the synthetic review digests and runs the reviewed fixture through the production exporter in a temporary workspace.

From the repository root, run this command with the pinned Node.js version and Git available.

```bash
node examples/retry-runbook/create-fixtures.mjs
```

The command prints the path to a new temporary workspace. It copies only the two synthetic source files, stages the retry policy in a fresh Git repository, and leaves the runbook in a standalone Markdown folder. The Git repository has no HEAD commit, so the manifest records `gitCommit: null`. Every source version is computed from the exact bytes in the copied file.

| Output | Contents |
| --- | --- |
| `quiz.config.json` | Absolute source roots and the selected files relative to their roots. |
| `inputs/source-manifest.json` | Selected paths, collection settings, file IDs, and fingerprints. |
| `drafts/retry.draft.json` | Both question types, conflicting retry-limit evidence, and an unsupported candidate. |
| `drafts/handoff.draft.json` | A separate topic about retry handoff. |
| `drafts/retry.reviewed.json` | Synthetic approved, draft, and rejected records. |
| `published/retry.json` | The two approved fixture questions and their recorded evidence. |
| `invalid/unsupported-version.json`, `invalid/draft-in-published.json` | Packages that fail the published schema. |
| `invalid/dangling-choice.json`, `invalid/unknown-source.json` | Schema-valid packages with broken references for semantic validation tests. |

The synthetic approval records use placeholder review digests for schema tests. Reviewed validation rejects those placeholders.

## Edit and validate a draft by hand

Build the workspaces and set up the Python CLI, then create a synthetic workspace and copy the draft to a new file. This walkthrough uses the fixture's own manifest and source IDs. [CLI setup](../../README.md#set-up-the-cli)

```bash
fixture_dir=$(node examples/retry-runbook/create-fixtures.mjs)
manual_draft="$fixture_dir/drafts/retry.manual.draft.json"
cp "$fixture_dir/drafts/retry.draft.json" "$manual_draft"
```

Open `$manual_draft` in a text editor and follow the [v1 authoring instructions](../../instructions/authoring-v1.md). Compare `q-3` with the `Retry limit` heading in the synthetic runbook and line 2 of the Git policy. Rewrite its `evidenceGap` to ask which source governs the retry limit. Keep both references, `correctChoiceIds: []`, `explanation: null`, and `review.status: "draft"`. Confirm `generationRun.instructionsVersion` is `"1"`. Keep the existing single-answer and multiple-answer questions.

```bash
ktether validate --stage draft --input "$manual_draft" --config "$fixture_dir/quiz.config.json"
```

Expect `evidence_unresolved` warnings for the two questions with evidence gaps and `[draft] Validation passed.` Keep the supplied manifest for this walkthrough so its source IDs match the draft.
