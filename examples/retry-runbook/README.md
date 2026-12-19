# Synthetic retry-runbook fixtures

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

The synthetic approval records use placeholder review digests for schema tests. The published sample is for structural validation until the reviewed-content digest and verification tasks are implemented.
