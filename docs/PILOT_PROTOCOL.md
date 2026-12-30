# Two-week pilot protocol

Use this protocol after the [installation walkthrough](DEPLOYMENT_RUNBOOK.md#exercise-installation-through-restore) and [synthetic release checks](TEST_PLAN.md#release-gate) pass on the intended environment. Copy the [blank results template](PILOT_RESULTS_TEMPLATE.md) into an approved private local location. The coordinator records observations there by hand.

## Before the trial

- Confirm three engineering teams. Each team names a creator, a different engineering reviewer, and two learners. A creator may also be one of the learners. Schedule both sessions on the creator's workstation. Use the [team confirmation handoff](PILOT_TEAM_CONFIRMATION.md) to record acceptances and handle any recruitment shortfall.
- Confirm permitted local sources, the team's drafting method, an approved backup destination, and permission for both learners to see the approved quiz and its references. For AI-assisted drafting, confirm that the selected sources are permitted for the tool and model and that the restricted setup has been verified on the intended environment. Manual drafting is available. [Security policy](../SECURITY.md)
- Use team and learner codes in the results. Keep scheduling, permission records, and identities in the team's existing private records. Keep private paths, source bodies, quiz and answer text, credentials, and raw prompts or logs out of the measurement file. Record observable behavior and diagnostic codes. Any public report uses reviewed, anonymized aggregates. [Data handling](SECURITY_AND_DATA_HANDLING.md#keeping-and-removing-local-data)

## Schedule

Use ten working days across two weeks.

| Days | Lead | Work |
| --- | --- | --- |
| Week 1, days 1–2 | Coordinator and creator | Confirm readiness and permissions, install from a clean checkout, and run the synthetic walkthrough. |
| Week 1, days 3–5 | Creator and reviewer | Prepare a draft from the permitted source set. Independently review every candidate intended for export, publish exactly ten approved questions with both question types, and back up the workspace. |
| Week 2, days 6–8 | Coordinator and learners | Observe two learners per team on the same workstation. Each learner takes one baseline attempt. |
| Week 2, day 9 | Creator and coordinator | Run the source-change and export safety checks in a disposable synthetic workspace. |
| Week 2, day 10 | Coordinator and product owner | Calculate results, compare them with the pilot targets, and record the decision and any fixes and reruns. |

## Measure authoring and review

Record elapsed minutes and the outcome for each activity. If an activity spans several work periods, sum the elapsed minutes of those periods. Record interruptions and retries alongside the measurement.

- **Installation** starts with a clean checkout and the pinned runtime available. Stop when the synthetic app first loads in the browser. Record dependency or runtime setup blockers separately.
- **Generation** starts when the creator begins preparing questions from the selected, staged source set. Stop when draft validation passes and the draft is ready for review. Include edits and retries. Record whether drafting was manual or AI-assisted.
- **Review** includes the time the independent reviewer spends checking evidence, recording decisions, and rechecking revisions. Include time spent on rejected questions. At export, count distinct questions by final disposition. Accepted questions appear in the approved export. Rejected questions have a final rejection. Record remaining drafts separately.
- A team completes authoring and review when its independent reviewer has checked every exported question and its valid export contains ten approved questions with both types. Back up that export before learner sessions. [Authoring and review workflow](CONTENT_GENERATION_WORKFLOW.md)

## Observe six learner sessions

Use the production loopback server and start each attempt from the **Practice what matters** catalogue. Set the viewport before opening the page. Use a 390 CSS px viewport for phone-width sessions on the same workstation. Allow normal input methods and accessibility tools.

| Session | Team | Learner | Viewport |
| --- | --- | --- | --- |
| A1 | A | A-L1 | Desktop |
| A2 | A | A-L2 | 390 px |
| B1 | B | B-L1 | 390 px |
| B2 | B | B-L2 | Desktop |
| C1 | C | C-L1 | Desktop |
| C2 | C | C-L2 | 390 px |

1. Say “Find your team's practice quiz, practice its questions, and submit your answers.” Observe the catalogue, the topic's **Practice** action, the answer controls, and the feedback after **Submit answer**. Record whether the learner reaches **Practice summary** and whether someone had to explain a control or intervene.
2. At results, say “Find the recorded source and location for this answer.” Pick a question with a heading or line reference before the session. Observe whether the learner can expand the result and identify the source and location without a hint. Record whether they notice that freshness is unchecked. Record the outcome even if the learner needed help reaching results.
3. At both widths, record any clipped text or controls, unexpected horizontal scrolling, and points where the learner hesitates or cannot proceed. Note issues with answer selection, submission, or evidence expansion. Record behavior without transcribing answers or evidence. [Learner UI reference](../assets/ui-reference/README.md#interaction-rules)
4. Give help if needed and record what required it. Score completion and evidence lookup separately as **Unassisted**, **Assisted**, **Incomplete**, or **Not run**. A quiz score has no bearing on these measures. Keep every planned baseline session in the denominator, including blocked or missed sessions. Record follow-up attempts separately from the baseline.

## Check source changes and publication

Use disposable synthetic copies and the [regression cases](TEST_PLAN.md#architecture-review-regression-cases). Record the expected dependent IDs before editing a fixture, then compare them with the reported IDs after changing a directly cited file and a file cited only through a linked process. Cover each agreed changed-file fixture.

Exercise export with draft and rejected questions, stale evidence, and a mismatched approval digest. Confirm drafts and rejected questions are excluded, stale or digest-mismatched exports fail, and the last valid package is preserved. Record the observed outcome and diagnostic codes. If an unsafe package is served, stop the pilot session, withdraw it, and block release. Keep incident details in the approved private reporting route. [Security policy](../SECURITY.md#reporting-vulnerabilities)

## Run the synthetic rehearsal

After installing the dependencies and Chromium, run these commands from the repository root.

```bash
npm run build
npm test -- tests/source-changes.test.ts tests/cli.test.ts tests/export-projection.test.ts tests/publish-package.test.ts
npm run test:e2e -- pilot-rehearsal.e2e.mts
```

The browser checks use the existing published demo fixtures. They map Retry procedure to Technical, Deployment rollback to Sales, and Incident handoff to Training. Playwright runs one attempt for each team on desktop and one at 390 CSS px. Each attempt checks question controls, submit confirmation, results, evidence location, and the freshness notice.

The CLI checks cover a changed runbook cited by a question and its linked process, plus a fixture in which the changed runbook is cited only through the process. They verify the reported question IDs and preserve the published package. The export tests verify exclusion of draft and rejected candidates, refusal of stale evidence and mismatched approvals, and preservation of the previous package.

Keep automated results separate from the live baseline. Browser assertions show that the flow works on synthetic fixtures. Unassisted learner outcomes and review time require observation and private records during the live pilot.

## Calculate and decide

- **Team completion** counts completed teams out of three. **Learner completion** counts unassisted result screens out of six baseline sessions. **Evidence lookup** counts unassisted source-and-location lookups out of the same six sessions.
- For each team, divide total review minutes by the number of accepted questions in its export. Sort the three team rates and take the middle value as the median. Compare the unrounded value with the target. A missing measurement or zero accepted questions leaves the median pending. Preserve each team rate so the calculation can be checked.
- Compare with the agreed targets. All three teams complete authoring and review. At least five of six learners complete unassisted and at least five of six find evidence unassisted. The median is at most three minutes per accepted question. Every changed-file fixture reports all dependent questions. No unsafe publication occurs. [Pilot decision](MVP_REVIEW_DECISIONS.md#pilot-decision)
- Record the outcome for each target, including missing evidence. Unsafe publication blocks release. For misses, assign a bounded fix and a repeat check with an owner, then retain the repeat outcome beside the original result.
