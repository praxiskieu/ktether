# Three-team quiz rehearsal

Generate question drafts for the Technical, Sales, and Training teams from selected project Markdown documents. Each draft contains ten questions, including single-answer and multiple-answer questions. These are rehearsal topics for the [verifier demo](../../docs/PILOT_TEAM_CONFIRMATION.md#verifier-demo). Real pilot teams use their own permitted source sets and independent reviewers.

| Team | Draft topic | Source documents |
| --- | --- | --- |
| Technical | Local authoring and recovery | [Content generation workflow](../../docs/CONTENT_GENERATION_WORKFLOW.md), [deployment runbook](../../docs/DEPLOYMENT_RUNBOOK.md) |
| Sales | MVP scope and pilot handoff | [MVP scope](../../docs/MVP_SCOPE.md), [pilot team confirmation](../../docs/PILOT_TEAM_CONFIRMATION.md) |
| Training | Learner session and evidence | [Pilot protocol](../../docs/PILOT_PROTOCOL.md), [UI interaction rules](../../assets/ui-reference/README.md#interaction-rules) |

## Generate and validate

Run these commands from the repository root after installing dependencies.

```bash
npm run build
pilot_dir=$(node examples/pilot-teams/create-drafts.mjs)
printf '%s\n' "$pilot_dir"
```

The generator creates a new temporary directory. Each team workspace has a configuration, copied source documents, a collected manifest, staged sources, and one draft under `drafts/<run-id>/quiz.draft.json`. Before returning, the generator checks every draft against the schema and confirms that each cited heading resolves in the recorded source bytes.

For example, validate the Technical draft again through the CLI.

```bash
team="$pilot_dir/technical"
set -- "$team"/drafts/*/quiz.draft.json
draft="$1"
config="$team/quiz.config.json"
npm run --silent validate -- --stage draft --input "$draft" --config "$config"
```

Use `sales` or `training` in place of `technical` to inspect the other workspaces. Keep the temporary directory for the rehearsal or remove it after you finish.

## Review and export

The generator leaves all questions in draft status. The independent reviewer checks the prompt, choices, correct choices, and explanation against the cited Markdown. In an interactive terminal, the reviewer can preview a decision for the first Technical question.

```bash
npm run --silent review -- --input "$draft" --question select-evidence \
  --decision approved --reviewer "Your name" --config "$config"
```

After checking the evidence, the reviewer adds `--apply` and confirms their decision at the prompt. For an unsupported question, record rejection or keep it in draft for revision. Replace or revise candidates as needed so the team finishes with ten evidence-backed approvals and both question types. Record accepted and rejected counts and elapsed review time in a private copy of the [pilot results template](../../docs/PILOT_RESULTS_TEMPLATE.md#authoring-and-review).

Once the reviewer has recorded all ten approvals, run reviewed validation, export, and check sources.

```bash
npm run --silent validate -- --stage reviewed --input "$draft" --config "$config"
npm run --silent export -- --input "$draft" --config "$config"
npm run --silent check-sources -- --input "$team/published/pilot-demo-technical.json" --config "$config"
```

Use the corresponding quiz ID `pilot-demo-sales` or `pilot-demo-training` for the other teams. The export must report ten approved questions. After export, follow the [backup procedure](../../docs/DEPLOYMENT_RUNBOOK.md#backup).
