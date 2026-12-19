# v0.1 pilot release decision

**2026-12-19 — Hold public release.** The synthetic rehearsal passed. The native installation and live pilot gates still lack verified evidence. Product owner sign-off is pending. This record uses repository evidence and contains no private pilot data.

## Pilot gate assessment

| Gate | Required evidence | Current assessment |
| --- | --- | --- |
| Team authoring and review | Three of three teams each export ten independently approved questions with both supported types. | Pending. Three rehearsal drafts exist. The real exports and independent review records are unverified. |
| Unassisted completion | At least five of six baseline learners reach Quiz results without help. | Pending. Six automated browser attempts passed. The human baseline is unverified. |
| Unassisted evidence lookup | At least five of six baseline learners locate the recorded source and its heading or line without a hint. | Pending. The browser rehearsal displayed the recorded locations. Human lookup outcomes are unverified. |
| Review time | Median of the three team rates is at most three minutes per accepted question. | Pending. No verified live review times and accepted counts are available for the calculation. |
| Changed-source coverage | Every changed-file fixture reports all dependent question IDs. | Passed in the synthetic rehearsal. The direct and linked-process fixture returned `q-1` and `q-2`. The process-only fixture returned `q-1` and preserved the prior published package. |
| Publication safety | Zero unsafe publications. | Synthetic checks passed. Draft and rejected questions were excluded. Stale evidence and mismatched approvals blocked export and preserved the previous package. Live safety evidence is pending. |

The [pilot criteria](MVP_REVIEW_DECISIONS.md#pilot-decision) define the targets. The [synthetic rehearsal record](MVP_TASKS.md#mvp-051) records the automated outcomes. Missing human measurements stay pending. The live pilot results belong in a private copy of the [results template](PILOT_RESULTS_TEMPLATE.md#results-and-decision).

## Actions before reassessment

| Action | Responsible role | Evidence needed |
| --- | --- | --- |
| Finish native installation verification. | Implementing maintainer and independent operator | Native results and independent Ubuntu and macOS walkthroughs through restore, with versions and limitations recorded in [MVP-047](MVP_TASKS.md#mvp-047). |
| Verify three team commitments and reviewed exports. | Pilot coordinator, creators, and independent reviewers | Explicit same-machine acceptance, distinct reviewer commitments, two scheduled learners per team, and one verified ten-question export per team. Reviewers record acceptance, rejection, and review time privately. [MVP-049](MVP_TASKS.md#mvp-049), [MVP-050](MVP_TASKS.md#mvp-050) |
| Run the six observed learner sessions and confirm the safety checks against the trial revision. | Pilot coordinator | Separate unassisted completion and evidence totals, the three review rates, and the source-change and safety outcomes. [MVP-051](MVP_TASKS.md#mvp-051) |
| Reassess the release. | Product owner | Compare each verified result with its target, document any corrective actions and reruns, and record the decision on the tested revision. |

If a measured target is missed, record the observed issue, one bounded fix, its owner, and the repeat check. For example, if four of six learners complete without help and the observer identifies a confusing submission control, fix that interaction and repeat the completion and evidence tasks. Preserve the baseline and the rerun separately. Any unsafe publication blocks release. Withdraw the affected package, correct the failure, and rerun the safety checks before reassessment. [Pilot protocol](PILOT_PROTOCOL.md#calculate-and-decide)

The pilot gate can pass when the product owner has verified the live evidence and all targets are met. Public release also requires the remaining [M6 gates](MVP_DELIVERY_PLAN.md#delivery-sequence-and-release-gates).
