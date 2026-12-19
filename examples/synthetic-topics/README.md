# Synthetic quiz topics

From the repository root, run `npm run demo` and open the printed loopback URL. **Practice quizzes** lists three topics, each with one single-answer question and one multiple-answer question.

| Topic | Learning goal | Source |
| --- | --- | --- |
| Retry procedure | Identify the checks and wait time before retrying. | [Retry policy](../retry-runbook/sources/git/retry-policy.json) and [retry runbook](../retry-runbook/sources/markdown/retry-runbook.md) |
| Deployment rollback | Recognize the rollback trigger and verify recovery. | [Deployment rollback runbook](sources/deployment-rollback.md) |
| Incident handoff | Transfer incident ownership and record what the incoming responder needs. | [Incident handoff runbook](sources/incident-handoff.md) |

The demo copies the sources into its new temporary workspace and regenerates manifests, synthetic review records, and published packages against those copies. All three packages go through the production exporter. The two additional topics use `deployment-rollback.config.json` and `incident-handoff.config.json` in that workspace. Press Ctrl+C to remove the workspace after use.
