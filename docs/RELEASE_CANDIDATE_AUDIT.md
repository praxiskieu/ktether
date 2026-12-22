# v0.1 release-candidate audit

**Decision for `5b92358` on 2026-12-19: hold public release.** This audit records the state of the candidate and the evidence needed before the release owner can authorize a tag. See the [draft changelog](../CHANGELOG.md#unreleased--v01-draft) and the [pilot release decision](PILOT_RELEASE_DECISION.md).

## Candidate verification

The checkout was cloned locally without reusing the working tree. Verification ran on Debian 12 x86-64 with Git 2.39.5, Node.js 26.15.1, npm 11.21.3, and the Playwright Chromium build. Debian verification does not satisfy the native Ubuntu or macOS gate.

| Check | Result |
| --- | --- |
| Locked install, lint, build, type checking, and repository tests | `npm ci` succeeded. `npm run check` passed all 276 tests. |
| Chromium learner flow on desktop and at 390 CSS px | `npm run test:e2e` passed all 20 tests, including six synthetic rehearsals. |
| Default server and fresh authoring | The default server loaded three checked-in synthetic quizzes. Fresh collect, stage, draft validation, and interactive review preview passed. The preview left the draft unchanged. |
| Demo export and source-change check | Reviewed validation and export passed on the built-in fixtures. The changed runbook reported `q-1` and `q-2`. Stale evidence blocked re-export and preserved the previous package. |
| Backup, tamper rejection, and restore | Backup and byte-identical restore passed. Restore rejected an altered snapshot before creating a destination. The restored server served all three quizzes with the original sources unavailable. |

Human approvals and live learner outcomes belong to the [pilot record](PILOT_RESULTS_TEMPLATE.md). Synthetic fixtures are used for the export and browser evidence in this audit.

## Public sample and media review

- Scanned 35 tracked files in `examples/`, `published/`, `tests/fixtures/`, and `assets/` for known credential prefixes, private-key headers, embedded URL credentials, and private home paths. The scoped scan produced no matches. The three checked-in packages have the synthetic fixture review label.
- Reviewed the [demo screenshots and recording](../assets/demo/README.md). The displayed evidence path belongs to an isolated synthetic workspace, and the CLI scenes use the copied synthetic source and affected question IDs. The earlier [media check](MVP_TASKS.md#mvp-057) recorded that the designer-preview controls are absent.
- **Candidate finding:** All four source-root entries across the three checked-in `published/` packages point to missing temporary demo directories. The learner server can use the recorded packages without source access. Their evidence paths cannot be reopened or checked from a fresh checkout. Before tagging, make the release examples reproducible using a fresh `npm run demo` workspace or another verified fixture distribution, and confirm that the learner and source-change walkthroughs use the resulting evidence.

**Follow-up:** The checked-in packages were removed. On a fresh checkout, `npm start` now prepares the three quizzes from the synthetic originals and keeps the cited files available for the session. Both startup paths are covered by the production server tests, including source-change checks against the generated workspace.

The scan covers the candidate's local tracked samples and available media. The release owner must check the exact distribution files again after the open gates are resolved.

## Gate assessment

| Gate | Available evidence | Release status |
| --- | --- | --- |
| M1 — Content core | [MVP-001–MVP-011](MVP_TASKS.md#m1--content-core) and repository checks cover schemas, relationships, reviewed digests, diagnostics, and exact-set scoring. | Local checks available. |
| M2 — Authoring | [MVP-012–MVP-027](MVP_TASKS.md#m2--authoring) cover collection, staging, review, export, and impact reports. | Ubuntu private-drafting inference and macOS Lima VZ verification remain open under [MVP-019](MVP_TASKS.md#mvp-019) and [MVP-020](MVP_TASKS.md#mvp-020). Use manual drafting for private inputs while those gates remain open. |
| M3 — Learner | [MVP-028–MVP-040](MVP_TASKS.md#m3--learner), the [UI reference](../assets/ui-reference/README.md), and Chromium tests cover the loopback catalogue, both question types, results, and open-attempt version handling. | Local checks available. |
| M4 — Try and operate | [Offline demonstration](../assets/demo/README.md), [deployment runbook](DEPLOYMENT_RUNBOOK.md), and [native CI workflow](../.github/workflows/native-ci.yml). | Hosted results and independent native walkthroughs through restore remain open under [MVP-046](MVP_TASKS.md#mvp-046) and [MVP-047](MVP_TASKS.md#mvp-047). |
| M5 — Pilot | [MVP-052 decision](PILOT_RELEASE_DECISION.md) and six automated synthetic rehearsals. | Three independently reviewed live team exports, six observed learner sessions, review-time and safety evidence, and product owner sign-off remain pending. |

## Release controls and handoff

- **License and notices.** The candidate used Apache-2.0. The project has since selected the [MIT License](../LICENSE), retained its [project notice](../NOTICE), and preserved its [third-party notices](../THIRD_PARTY_NOTICES.md). The owner still needs to confirm copyright and release authority. [MVP-053](MVP_TASKS.md#mvp-053)
- **Contributor workflow.** The [contributor walkthrough](../CONTRIBUTING.md), [bug form](../.github/ISSUE_TEMPLATE/bug-report.yml), [feature form](../.github/ISSUE_TEMPLATE/feature-request.yml), and [pull request template](../.github/pull_request_template.md) have local verification. Native walkthrough evidence and hosted template rendering are pending. [MVP-054](MVP_TASKS.md#mvp-054), [MVP-055](MVP_TASKS.md#mvp-055)
- **Security intake.** [SECURITY.md](../SECURITY.md) currently lists no supported releases. The repository owner needs to verify external reporting and private receipt before listing an intake route as verified. [MVP-056](MVP_TASKS.md#mvp-056)
- **Public media.** The [synthetic recording and screenshots](../assets/demo/README.md) are prepared for a later release. [MVP-057](MVP_TASKS.md#mvp-057)

Retest the final candidate after remediation, record the exact revision and artifact checksums, and obtain release-owner authorization before [MVP-059](MVP_TASKS.md#mvp-059).
