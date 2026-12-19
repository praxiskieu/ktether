# Pilot team confirmation

Use this handoff with the [pilot protocol](PILOT_PROTOCOL.md). Prepare candidate slots while the [installation walkthrough and native acceptance evidence](MVP_TASKS.md#mvp-047) are pending. Start recruitment after the synthetic acceptance flow through M4 passes. [Delivery plan status](MVP_DELIVERY_PLAN.md#status)

## Draft invitation

**Subject** — Two-week local quiz pilot

> We’re looking for three engineering teams to try turning a small set of approved local Git and Markdown sources into a ten-question practice quiz. Your team would designate a creator, a separate engineering reviewer, and two learners. The reviewer checks every question intended for export against its original evidence.
>
> Both learners take one observed quiz attempt on the creator’s workstation during the second week. The team can draft manually or use a verified, organization-approved AI setup. The pilot coordinator records timing and usability observations privately.
>
> If your team can participate, please reply through the agreed private channel with explicit acceptance of the same-machine format, the role assignments, and two proposed session times with a time zone. Please also identify who can confirm source access, model permission if applicable, and the backup destination. Keep source files, credentials, and private paths in your existing approved records.

## Verify each team's commitment

The coordinator completes these checks for each of the three teams before marking it confirmed.

1. Record the team’s explicit yes to the two-week, same-machine handoff and the date of that response. A nomination, tentative reply, or silence stays pending. Record a decline and its reason if the team shares one.
2. Confirm one creator, a different engineering reviewer, and two learners. Obtain the reviewer’s agreement to check evidence and record their own decisions. A creator may also be one of the learners. Confirm both learner slots on the creator’s workstation and record the times and time zone.
3. Confirm permission to use the exact local source selection and permission for the reviewers and learners to see the material they need. Record manual or AI-assisted drafting. For AI-assisted drafting, confirm that the approved tool and model may receive those sources and that the restricted setup has been verified on the intended host. For manual drafting, record model permission as not applicable.
4. Record the approved backup destination privately. The destination must be outside the project and original source roots, on an approved separate device or managed backup volume. Use the same backup and restore procedure as the installation walkthrough. [Backup runbook](DEPLOYMENT_RUNBOOK.md#backup)
5. In a private copy of the [results template](PILOT_RESULTS_TEMPLATE.md), record confirmation statuses against team codes. Keep the original acceptance, contact details, exact source selection, permission record, and backup location in the team's approved private records. Store a reference to those records in the private copy when useful.

## Verifier demo

Use the [commitment checks](#verify-each-teams-commitment) as the source for this demo. Record the outcomes in a disposable copy of the [team confirmation template](PILOT_RESULTS_TEMPLATE.md#team-confirmation-and-scheduling).

| Demo team | Evidence shown | Verifier outcome |
| --- | --- | --- |
| Technical | The team explicitly accepted the same-machine handoff. The creator and independent reviewer agreed to their roles, both learners are scheduled, source permissions and any applicable model permission are recorded, and the backup destination is approved. | Confirmed in demo |
| Sales | The team named an independent reviewer whose agreement is still pending. | Pending — reviewer commitment missing |
| Training | The team scheduled the first learner session. The second session is still pending. | Pending — second learner session missing |

These synthetic examples count only in the demo. Live MVP-049 confirmations require private records of actual commitments.

Use the [three-team quiz rehearsal](../examples/pilot-teams/README.md) to prepare draft questions for the same demo teams.

## Decide when recruitment closes

Agree on a response date with the coordinator before outreach. At that date, count only teams with explicit acceptance, agreed roles, both sessions scheduled, and the required permissions and backup destination confirmed.

- With three confirmed teams, hand off the private session schedule and permitted source sets to the creators and reviewers for [quiz preparation](MVP_TASKS.md#mvp-050).
- If fewer than three teams accept because the same-machine requirement prevents participation, record the reasons and reassess the v0.2 portable learner bundle before broader launch. Keep the v0.1 pilot on the agreed workstation format. [Pilot handoff decision](MVP_REVIEW_DECISIONS.md#resolved-implementation-and-pilot-decisions)
- If fewer than three teams are confirmed for other reasons, record the shortfall and the blockers for the coordinator. Keep the pilot pending while availability or approvals are resolved. An outstanding response or an unstarted recruitment window does not establish a same-machine blocker.
