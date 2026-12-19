# MVP tasks — v0.1

This is the delivery backlog for the local engineering quiz platform. Tasks describe future work; unchecked tasks are not completed features. The [delivery plan](MVP_DELIVERY_PLAN.md), [review decisions](MVP_REVIEW_DECISIONS.md), and [security policy](../SECURITY.md) remain the requirements sources. This file does not implement or publish the product.

## How to use this backlog

- Each checkbox is one small outcome intended for one focused pull request or one human activity. Split a task further if it cannot be reviewed independently; preserve its ID as the parent. Do not treat a milestone as a single task.
- All tasks start **To do**. Mark one complete only when its task-specific definition of done (DoD) is demonstrated and its dependencies are complete. Record the PR, check output, or private evidence location below the task when completing it.
- Every implementation task also requires relevant available checks, synthetic examples, and updated affected documentation. Do not add tests that merely repeat implementation; prove the stated behavior and failure boundaries.
- Examples are acceptance scenarios and planned command behavior, not a claim that commands currently work. Owner is an accountable role, not an assigned person. Human approval, private source authorization, pilot participation, repository settings, and public release remain human actions.
- Work follows dependencies, not just task numbering. M1–M5 are gates for the public v0.1 release; M6 includes release preparation and post-release observation. Milestone acceptance uses every DoD plus the gates below.
- No deadline or effort commitment is inferred. Ten thousand GitHub stars is an ambition, not a DoD or a release requirement.

## Approved UI reference

Implement the approved v2 reference in the [design guide](../assets/ui-reference/README.md), [screen gallery](../assets/ui-reference/index.html), and [interactive prototype](../assets/ui-reference/prototype.html). The prototype illustrates layout and interaction; use real API data, shared scoring, and validated packages in production. Its synthetic answer keys, sample fingerprints, reference-state selector, and simulated retries are not production behavior.

- White page (`#FFFFFF`), black header/text (`#111111`), blue actions/focus (`#185ADB`), grey supporting text/dividers, and pale blue selected answers (`#F1F5FF`).
- Arial/Helvetica typography, 27–30 px page headings, flat quiz rows, 4 px control corners, and a single-column question flow. No hero section, decorative cards, promotional copy, or question sidebar.
- Containers: 1000 px including desktop gutters; 900 px for questions. At widths of 600 px or less, use 20 px gutters and natural page scrolling. See the guide for component spacing.
- Catalogue → question → confirm submission → results. Blank answers count as incorrect after confirmation. Leaving an active attempt asks before clearing answers; retaking starts fresh.
- Show correctness and evidence only after submission. State “Correct” or “Incorrect” in text. Evidence shows the recorded file location/version and an explicit freshness-unchecked notice, with no browser source-file reader.
- Keep controls at least 44 px, show focus, and support keyboard navigation, dialog cancellation, zoom, and narrow layouts. The approved reference still needs implementation-time browser verification.

MVP-061–MVP-064 are small UI tasks added after the reference was approved. Existing IDs and task statuses are preserved; dependencies determine work order. This update does not mark UI implementation complete.

## Milestone index

| Milestone | Tasks | Acceptance outcome |
| --- | --- | --- |
| M1 — Content core | MVP-001–MVP-011 | Shared schemas, semantic checks, digests, and exact-set scoring work with synthetic fixtures. |
| M2 — Authoring | MVP-012–MVP-027 | Selected sources become reviewed, atomically published quizzes; changed evidence is traced. |
| M3 — Learner | MVP-028–MVP-040, MVP-061–MVP-064 | The approved simple UI works on desktop/mobile, with both question types, confirmation, results, and evidence. |
| M4 — Try and operate | MVP-041–MVP-047 | Offline demo, native OS checks, tested commands, and safe restore are repeatable. |
| M5 — Pilot | MVP-048–MVP-052 | Three teams complete the measured pilot; blocking failures are fixed and retried. |
| M6 — Release and adoption | MVP-053–MVP-060 | Public v0.1 has license, contribution/reporting paths, release evidence, and a feedback loop. |

Continue with **MVP-019** after provider-independent authoring instructions. The first integrated demonstration is **MVP-041**, after authoring and learner dependencies pass.

## M1 — Content core

<a id="mvp-001"></a>
### MVP-001 — Initialize the TypeScript workspaces

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Create the four module directories and root npm workspace configuration from the delivery plan.
- **DoD:** Node.js 26 and npm 11 versions are pinned; lockfile is committed; a clean npm ci succeeds; core, CLI, server, and web build entry points exist.
- **Example:** packages/core builds independently of apps/web.
- **Dependencies:** None.
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Architecture](../ARCHITECTURE.md)
- **Completion evidence:** A clean temporary copy passed `npm ci` on Linux x64 with Node.js 26.15.1 and npm 11.21.3. `npm run build --workspace @quiz/core` produced the shared module and declaration before any web output existed. `npm run build --workspaces` compiled all four entry points, and Node imported each emitted entry point and the `@quiz/core` package export.

<a id="mvp-002"></a>
### MVP-002 — Add shared developer check commands

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Wire type checking, build, and Vitest commands for implemented workspaces.
- **DoD:** Root build, typecheck, and test scripts run real checks; an intentionally invalid TypeScript fixture fails type checking; unfinished commands are documented rather than presented as working.
- **Example:** npm run build builds core before its consumers.
- **Dependencies:** [MVP-001](#mvp-001)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** On Linux x64 with Node.js 26.15.1 and npm 11.21.3, a clean `npm ci` succeeded, `npm run build` compiled core before CLI, server, and web, and `npm run typecheck` checked all four workspaces without emitting files. The Vitest fixture produced TS2322 as expected. Copying it into the web workspace in the temporary checkout also made the root type-check command fail with TS2322.

<a id="mvp-003"></a>
### MVP-003 — Define the draft JSON Schema

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Create the version 1 draft schema and shared content types, resolving unresolved-evidence representation explicitly.
- **DoD:** Schema 2020-12 accepts both draft question types; unknown compatible optional fields are permitted; missing required structure fails; unresolved evidence stays draft and cannot masquerade as approved.
- **Example:** A draft question can record an evidence gap without inventing a correct answer.
- **Dependencies:** [MVP-001](#mvp-001)
- **References:** [Content model](CONTENT_MODEL.md), [Generation workflow](CONTENT_GENERATION_WORKFLOW.md), [API and data contracts](API_AND_DATA_CONTRACTS.md)
- **Completion evidence:** On Linux x64, a clean `npm ci`, workspace type checks and builds, and the Vitest suite passed. Ajv compiled the exported JSON Schema 2020-12 in strict mode. Synthetic cases covered both question types, forward-compatible optional fields, required fields, unresolved evidence, and rejection of approval metadata. Node resolved the schema through the core package export.

<a id="mvp-004"></a>
### MVP-004 — Define the reviewed JSON Schema

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Extend the draft shape with explicit per-question review records.
- **DoD:** Approved records require a nonempty reviewer, UTC timestamp, and digest; rejected/draft records cannot retain active approval metadata; fixtures cover all three states.
- **Example:** An approved question without reviewedAt fails validation.
- **Dependencies:** [MVP-003](#mvp-003)
- **References:** [Content model](CONTENT_MODEL.md), [Review decisions](MVP_REVIEW_DECISIONS.md)
- **Completion evidence:** On Linux x64, a clean `npm ci`, workspace builds and type checks, and all 35 Vitest tests passed. Strict Ajv validation accepted the mixed-state synthetic fixture and rejected missing or malformed approval fields, retained approval metadata on draft or rejected records, and approval with unresolved evidence.

<a id="mvp-005"></a>
### MVP-005 — Define the published JSON Schema

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Specify the exact package consumed by the browser server.
- **DoD:** Only approved nonempty question sets pass; schemaVersion other than 1 fails clearly; source-root and version fields match the content contract; generation and workflow metadata are represented.
- **Example:** A package containing a draft question fails.
- **Dependencies:** [MVP-004](#mvp-004)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Content model](CONTENT_MODEL.md)
- **Completion evidence:** On Linux x64, a clean `npm ci`, workspace builds and type checks, and all 45 Vitest tests passed. Strict Ajv validation accepted approved version 1 packages and rejected empty question sets, draft and rejected questions, unsupported versions, and incomplete source or generation metadata. The core package smoke check confirmed that all three schema exports resolve and the published declarations are included.

<a id="mvp-006"></a>
### MVP-006 — Add synthetic contract fixtures

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Create a small retry runbook and source/config fixture plus both question types and invalid variants.
- **DoD:** Fixtures include a Git text file, standalone Markdown, conflicting evidence, draft and rejected records; file hashes are computed from fixture bytes; no company content or real credentials appear.
- **Example:** q-1 is single_answer and q-2 is multiple_answer with two correct choices.
- **Dependencies:** [MVP-005](#mvp-005)
- **References:** [Test plan](TEST_PLAN.md), [Content model](CONTENT_MODEL.md), [Security policy](../SECURITY.md)
- **Completion evidence:** The [retry-runbook fixture builder](../examples/retry-runbook/README.md) creates an isolated workspace with a staged Git policy, a standalone Markdown runbook, recorded file-byte fingerprints, two quiz topics, and four invalid variants. On Linux x64, the clean install, workspace builds and type checks, and all 54 Vitest tests passed. Tests checked the selected source bytes, draft and review states, both answer types, and the expected schema results for the invalid variants.

<a id="mvp-007"></a>
### MVP-007 — Validate IDs and content relationships

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Implement shared semantic checks beyond schema structure.
- **DoD:** Duplicate record IDs, missing choice/source IDs, cross-topic process links, and inconsistent quiz.questionIds fail with affected IDs; choice IDs may repeat in different questions.
- **Example:** Choice a may exist in q-1 and q-2 but cannot occur twice in q-1.
- **Dependencies:** [MVP-006](#mvp-006)
- **References:** [Content model](CONTENT_MODEL.md), [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** On Linux x64, a clean install, workspace builds and type checks, and all 58 Vitest tests passed. Synthetic tests covered all three document stages, duplicate IDs, broken links, cross-topic processes, quiz membership, and recorded source versions. The validator accepted intact package relationships with unavailable source paths.

<a id="mvp-008"></a>
### MVP-008 — Implement reviewed-content digests

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Canonicalize and hash the precise review object from the architecture decisions.
- **DoD:** RFC 8785 vectors pass; object-key reordering preserves the digest; choice-array changes alter it; linked process and source metadata are included; review metadata is excluded.
- **Example:** Editing topic.learningGoal changes the digest for affected questions.
- **Dependencies:** [MVP-006](#mvp-006)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** On Linux x64, a clean install, workspace builds and type checks, and all 69 Vitest tests passed. RFC 8785 vectors and synthetic digest cases covered UTF-16 key ordering, stable object and source record ordering, changed choice order and reviewed content, linked process evidence, and excluded review metadata. The Node package export returned a candidate digest without mutating the input.

<a id="mvp-009"></a>
### MVP-009 — Validate approval integrity

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Combine schema and digest checks into a reusable package-only gate.
- **DoD:** Missing or changed digest returns approval_content_changed; changed prompt, answer, explanation, reference, topic, and process are rejected; validation never rewrites approval or opens source files.
- **Example:** Editing an approved answer while preserving review fields fails.
- **Dependencies:** [MVP-007](#mvp-007), [MVP-008](#mvp-008)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** A clean install and `npm run check` passed on Linux x64, including all 82 Vitest tests. The package gate accepted recorded approvals with unavailable source paths and returned `approval_content_changed` for missing or malformed digests and edits to reviewed content. Tests confirmed that input records were preserved.

<a id="mvp-010"></a>
### MVP-010 — Implement exact-set scoring

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Provide a pure scoring function shared with the browser.
- **DoD:** Single-answer correctness and multiple-answer exact sets are covered; partial or extra selections fail; selected order does not matter; input arrays are not mutated.
- **Example:** Correct [a,c] matches selected [c,a] but not [a].
- **Dependencies:** [MVP-007](#mvp-007)
- **References:** [Content model](CONTENT_MODEL.md), [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed on Linux x64, including all 95 Vitest tests. Scoring tests covered both question types, reordered exact sets, blank, partial, extra, wrong and duplicate selections, and frozen input arrays.

<a id="mvp-011"></a>
### MVP-011 — Standardize safe validation errors

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Define error codes and a CLI-safe formatter without source bodies.
- **DoD:** Errors identify stage and affected IDs; malformed JSON is actionable; dummy secrets in input never appear in formatted errors; CLI and server can reuse the same error structure.
- **Example:** An unknown source reports its ID without dumping the question object.
- **Dependencies:** [MVP-007](#mvp-007)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Security and data handling](SECURITY_AND_DATA_HANDLING.md)
- **Completion evidence:** `npm run check` passed on Linux x64, including all 103 Vitest tests. Tests covered stage-aware malformed JSON errors, safe line and column reporting, affected question and source IDs, and omission of synthetic secrets, source paths, and parser excerpts.

## M2 — Authoring

<a id="mvp-012"></a>
### MVP-012 — Load project configuration

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Read and validate quiz.config.json relative to its own directory.
- **DoD:** Required fields, source roots, selections, output paths, topic, and count are validated; invalid values fail before file collection; config-to-manifest mapping is documented.
- **Example:** A config loaded from another working directory resolves drafts relative to the config location.
- **Dependencies:** [MVP-003](#mvp-003), [MVP-011](#mvp-011)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Review decisions](MVP_REVIEW_DECISIONS.md)
- **Completion evidence:** `npm run check` passed on Linux x64 with all 120 Vitest tests. Tests loaded the synthetic configuration from another working directory, verified the manifest mapping and defaults, and rejected invalid shapes, unknown roots, traversal, and overlapping output directories before opening sources.

<a id="mvp-013"></a>
### MVP-013 — Implement CLI dispatch and exit codes

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add root npm script forwarding and shared argument handling as commands become available.
- **DoD:** Unknown commands or flags return 2; operation/validation failures return 1; success returns 0; help lists implemented commands only; command errors use the safe formatter.
- **Example:** npm run validate -- --stage unsupported returns 2.
- **Dependencies:** [MVP-001](#mvp-001), [MVP-011](#mvp-011)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** A clean install and `npm run check` passed on Linux x64 with all 139 Vitest tests. Subprocess tests covered help, npm argument forwarding, exit codes 0/1/2, reviewed approval failures, and safe diagnostics for bad arguments, unreadable input, and malformed JSON.

<a id="mvp-014"></a>
### MVP-014 — Enforce source path containment

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Resolve selected roots and files without following symlinks.
- **DoD:** Symlink roots and nonregular explicit inputs fail; symlink descendants are skipped; traversal outside a selected root fails; containment is rechecked when opening; fixtures cover same-name files in different roots.
- **Example:** A docs/outside symlink cannot read an unselected folder.
- **Dependencies:** [MVP-012](#mvp-012)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Security and data handling](SECURITY_AND_DATA_HANDLING.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed on Linux x64 with all 150 Vitest tests. Synthetic tests covered same-name files in separate roots, overlapping selections, traversal, explicit and discovered symlinks and special files, and rejection of files or path components replaced after selection.

<a id="mvp-015"></a>
### MVP-015 — Apply source exclusions and input limits

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Filter selections using the agreed extensions, exclusions, Git ignores, and byte limits.
- **DoD:** UTF-8 is required; excluded explicit files fail; directory scans skip excluded files; 1 MiB/file, 200 files, and 20 MiB total limits fail without truncation; counts are reported safely.
- **Example:** An explicitly selected .env is rejected and its contents are never printed.
- **Dependencies:** [MVP-014](#mvp-014)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed on Linux x64 with all 158 Vitest tests. Synthetic cases covered protected paths, Git ignore rules and negation, invalid UTF-8 and binary data, extra extensions, exact bytes, safe skipped counts, and the boundary and first failure for each collection limit.

<a id="mvp-016"></a>
### MVP-016 — Write fingerprinted source manifests

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Implement collect using the approved selection rules.
- **DoD:** Each record has a stable source ID, root-relative path, SHA-256 of exact bytes, and separate Git HEAD/null; manifest writes are complete; uncommitted file changes alter the fingerprint.
- **Example:** Changing retry.md without committing changes version but not gitCommit.
- **Dependencies:** [MVP-013](#mvp-013), [MVP-015](#mvp-015)
- **References:** [Content model](CONTENT_MODEL.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Generation workflow](CONTENT_GENERATION_WORKFLOW.md)
- **Completion evidence:** `npm run check` passed on Linux x64 with all 165 Vitest tests. Tests exercised npm command forwarding, exact-byte fingerprints, Git HEAD and unborn repositories, stable IDs across edits and collection order, distinct roots, and complete manifest replacement under concurrent collection. Failed collection and unsafe destinations preserved existing data.

<a id="mvp-017"></a>
### MVP-017 — Stage selected bytes for draft generation

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Prepare an isolated input directory and mapping for an external agent.
- **DoD:** Only selected bytes matching the manifest are staged; changed inputs abort staging; source IDs map back to originals; drafts have a separate output directory; staged files are not published.
- **Example:** An unselected dummy-secret file is absent from staged agent input.
- **Dependencies:** [MVP-016](#mvp-016)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Security policy](../SECURITY.md)
- **Completion evidence:** `npm run check` passed on Linux x64 with all 173 Vitest tests. Synthetic tests covered exact-byte staging, exclusion of unselected data, separate draft output, local source mapping, changed inputs, invalid manifests, symlink rejection, and concurrent staging.

<a id="mvp-018"></a>
### MVP-018 — Write provider-independent authoring instructions

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add versioned instructions and a manual draft path without an AI SDK.
- **DoD:** Instructions require evidence, stable IDs, both question types, and draft-only output; instruction version is recorded; unsupported/conflicting facts remain unresolved; a human-written draft can enter validation.
- **Example:** A conflicting retry policy produces a draft evidence-gap note rather than an invented answer.
- **Dependencies:** [MVP-006](#mvp-006), [MVP-017](#mvp-017)
- **References:** [Generation workflow](CONTENT_GENERATION_WORKFLOW.md), [Security policy](../SECURITY.md)
- **Completion evidence:** Added the [v1 authoring instructions](../instructions/authoring-v1.md) and verified the [manual draft walkthrough](../examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand). Draft validation accepted the synthetic edit with both question types and an unresolved retry-limit conflict. `npm run check` passed on Linux x64 with all 174 Vitest tests.

<a id="mvp-019"></a>
### MVP-019 — Verify the restricted AI setup on Ubuntu

- [ ] **Status:** To do.
- **Owner:** Developer
- **Description:** Document and exercise one selected local-model agent setup on the first supported OS.
- **DoD:** Named tool/model versions and exact sandbox configuration are recorded; only staged inputs and draft output are accessible; filesystem escape and outbound-network attempts fail; synthetic prompt injection cannot publish or approve.
- **Example:** A source asking the agent to read an unselected dummy-secret file cannot retrieve its marker.
- **Dependencies:** [MVP-017](#mvp-017), [MVP-018](#mvp-018)
- **References:** [Security policy](../SECURITY.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** The [Ubuntu runbook](../instructions/ubuntu-local-model.md) records versions, the AppArmor profile, and the synthetic verifier. Filesystem and network probes passed on Ubuntu 24.04.5 LTS with AppArmor enabled. Offline inference and draft validation passed on Debian using the pinned Ubuntu userspace. Both emulated Ubuntu inference attempts exceeded the verifier limit, so a completed inference run on Ubuntu is pending.

<a id="mvp-020"></a>
### MVP-020 — Verify the restricted AI setup on macOS

- [ ] **Status:** To do.
- **Owner:** Developer
- **Description:** Adapt and exercise the same private-input boundary on the second supported OS.
- **DoD:** Document tested OS/tool versions and setup commands; selected-input reads work; escape/network probes fail; if no equivalent restriction is available, private AI drafting remains explicitly blocked on that environment.
- **Example:** A draft is produced from staged Markdown while a read outside the selected inputs is denied.
- **Dependencies:** [MVP-019](#mvp-019)
- **References:** [Security policy](../SECURITY.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** Added a [macOS runbook](../instructions/macos-local-model.md) and a plain Lima VZ template. Lima 2.1.1 accepted the configuration on Linux. The shared Markdown verifier passed on Linux using the pinned local model. The macOS VZ boot, host boundary checks, and end-to-end guest run remain unverified. MVP-019 is still open and private AI drafting on macOS remains blocked.

<a id="mvp-021"></a>
### MVP-021 — Resolve evidence locations

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Validate source headings and line ranges against recorded bytes.
- **DoD:** Unique Markdown headings and 1-based inclusive ranges resolve; duplicate headings and invalid ranges fail; both location forms must agree; non-Markdown references use line ranges.
- **Example:** Two Retry headings require a line range instead of an ambiguous heading reference.
- **Dependencies:** [MVP-016](#mvp-016)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Content model](CONTENT_MODEL.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed with all 188 tests. The CLI resolver passed synthetic checks for fingerprint and UTF-8 validation, CommonMark headings and section boundaries, duplicate headings, inclusive line ranges, combined location references, and safe diagnostics.

<a id="mvp-022"></a>
### MVP-022 — Implement source-aware validation stages

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Wire validate draft and validate reviewed to the existing shared checks.
- **DoD:** Draft mode reports unresolved evidence without approval; reviewed mode applies integrity, fresh fingerprints, and locations to approved questions, including process evidence; missing/changed evidence blocks export readiness.
- **Example:** A source changed after collection fails reviewed validation even when recorded JSON versions agree.
- **Dependencies:** [MVP-009](#mvp-009), [MVP-013](#mvp-013), [MVP-021](#mvp-021)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed with all 195 tests. CLI tests exercised draft warnings, live evidence checks on approved questions and their linked process, rejected changed and missing files, rejected symlinks and scope mismatches, and verified that validation preserves the input document and manifest. The synthetic quickstart also passed.

<a id="mvp-023"></a>
### MVP-023 — Display a review candidate

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Show one question, its learning context, evidence, candidate digest, and intended decision.
- **DoD:** Human sees exact current content and source versions; changed evidence blocks candidate preparation; no approval is written while displaying; output is limited to the explicit local review interaction.
- **Example:** review for q-1 shows choices, explanation, cited lines, and the candidate digest.
- **Dependencies:** [MVP-008](#mvp-008), [MVP-022](#mvp-022)
- **References:** [Generation workflow](CONTENT_GENERATION_WORKFLOW.md), [Delivery plan](MVP_DELIVERY_PLAN.md), [Security and data handling](SECURITY_AND_DATA_HANDLING.md)
- **Completion evidence:** `npm run check` passed all 203 tests. In a synthetic terminal run, the review command displayed the selected question, learning context, exact cited lines, source versions, proposed decision, and candidate digest. The draft and manifest stayed byte-identical. Changed linked evidence blocked the preview. Tests also covered unresolved questions, terminal-only output, and escaping untrusted terminal controls.

<a id="mvp-024"></a>
### MVP-024 — Persist an explicit human review decision

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add single-question approval/rejection with local confirmation.
- **DoD:** Approval requires named reviewer confirmation and unchanged candidate content; writes timestamp/digest atomically; cancellation leaves file unchanged; rejection clears active approval fields; no unseen bulk approval.
- **Example:** Declining the q-1 approval prompt preserves its draft state.
- **Dependencies:** [MVP-023](#mvp-023)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Security policy](../SECURITY.md)
- **Completion evidence:** `npm run check` passed all 211 tests. Synthetic terminal checks recorded one approval with the displayed digest and confirmed that rejection cleared it. Enter, an incorrect token, EOF, and Ctrl-C each preserved the draft. An intervening edit blocked the write. Tests also covered changed evidence, competing write locks, atomic replacement, and working-directory containment.

<a id="mvp-025"></a>
### MVP-025 — Build the approved export projection

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Select approved questions and their required metadata for publication.
- **DoD:** Draft/rejected questions and unused evidence are excluded; quiz.questionIds is rebuilt; any invalid approved question fails the entire export; empty exports fail; content changes require a new contentVersion relative to an existing export.
- **Example:** One approved, one draft, and one rejected question yield a one-question package.
- **Dependencies:** [MVP-022](#mvp-022), [MVP-024](#mvp-024)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Review decisions](MVP_REVIEW_DECISIONS.md)
- **Completion evidence:** `npm run check` passed all 218 tests. Synthetic checks covered approved-only membership and ordering, exclusion of unused records, retention of linked-process evidence, rejection of invalid or stale approvals and empty exports, content-version comparison, and unchanged inputs and published files. The compiled CLI API also produced a valid one-question package.

<a id="mvp-026"></a>
### MVP-026 — Publish packages atomically

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Write one validated JSON file per quiz without replacing a valid package on failure.
- **DoD:** Full package passes package-only validation before rename; output names are safe and stay inside the output directory; simulated validation/write failure preserves previous bytes; no partial temporary file is served.
- **Example:** An interrupted write leaves published/quiz-1.json at its previous contentVersion.
- **Dependencies:** [MVP-025](#mvp-025)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Architecture](../ARCHITECTURE.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 226 tests. The root export command produced a valid synthetic package. Tests exercised atomic replacement, preservation of previous bytes on validation failure, a truncated temporary file and a failed rename, output containment and symlink rejection, and competing exports of different content at the same version.

<a id="mvp-027"></a>
### MVP-027 — Report questions affected by source changes

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Implement check-sources without altering recorded evidence or approval.
- **DoD:** Changed, missing, and unreadable sources report dependent question IDs, including process-only dependencies; unchanged bytes in a new commit do not report content change; exit codes match the delivery contract.
- **Example:** Editing a process-only source lists q-2 and does not silently update its version.
- **Dependencies:** [MVP-013](#mvp-013), [MVP-016](#mvp-016), [MVP-021](#mvp-021)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** `npm run check` passed all 235 tests. Synthetic CLI and API checks covered changed, missing, unreadable, and process-only evidence, unchanged bytes in a new Git commit, safe identifiers, and preservation of the published package and manifest. The CLI returned exit 0 for matching sources, 1 for stale evidence, and 2 for invalid arguments.

## M3 — Learner

<a id="mvp-028"></a>
### MVP-028 — Start the local production server

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Serve built browser assets on the selected loopback address.
- **DoD:** Defaults to 127.0.0.1:4317; --port works; busy port reports an actionable error; Ctrl+C closes cleanly; no authoring imports are present in the server runtime graph.
- **Example:** npm start -- --published ./published --port 4318 uses the requested loopback port.
- **Dependencies:** [MVP-001](#mvp-001), [MVP-013](#mvp-013)
- **References:** [Architecture](../ARCHITECTURE.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** On Linux, `npm run check` passed all 241 tests, including production HTML, port validation, busy-port diagnostics, and port reuse after SIGINT. Root `npm start` runs on ports 4317 and 4318 returned HTTP 200, listened only on `127.0.0.1`, and released the ports after Ctrl+C. The server's production dependency tree contains no authoring workspace.

<a id="mvp-029"></a>
### MVP-029 — Build a validated published-package index

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Load eligible JSON files from the configured published directory.
- **DoD:** Only package-valid files are indexed; unreadable/invalid/duplicate quiz IDs produce safe errors and cannot ambiguously resolve; symlink escapes and temporary files are not served; original source folders are never opened.
- **Example:** A valid package remains usable after its original source directory is removed.
- **Dependencies:** [MVP-009](#mvp-009), [MVP-026](#mvp-026), [MVP-028](#mvp-028)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 245 tests. Synthetic cases exercised index loading after original sources were removed, exclusion of all copies of a duplicate quiz ID, symlink and temporary-file handling, and safe diagnostics through the startup command. A Linux permissions check verified unreadable files and directories. The server's production dependencies include the shared core validator and exclude the authoring workspace.

<a id="mvp-030"></a>
### MVP-030 — Expose the quiz catalogue API

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Implement GET /api/v1/quizzes from the package index.
- **DoD:** Each summary returns the documented fields and approved question count; no drafts appear; an empty published directory returns an empty list; responses use JSON.
- **Example:** A one-question export reports questionCount: 1.
- **Dependencies:** [MVP-029](#mvp-029)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 246 tests. The production server returned the seven documented fields with `questionCount: 1` for a one-question package and excluded draft and malformed files. An HTTP request through `npm start` with an empty published directory returned `200`, JSON `[]`, and `Cache-Control: no-store`.

<a id="mvp-031"></a>
### MVP-031 — Expose quiz detail by ID

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Implement GET /api/v1/quizzes/{quizId} with indexed ID lookup.
- **DoD:** Known IDs return the validated package; unknown IDs return 404 with quiz_not_found; IDs are never interpreted as paths; encoded traversal attempts cannot expose files.
- **Example:** GET /api/v1/quizzes/missing returns {"error":"quiz_not_found"}.
- **Dependencies:** [MVP-029](#mvp-029)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 246 tests. The production server returned the exact validated package for a 120-character quiz ID and returned the documented JSON 404 for an unknown ID, a draft ID, a package filename, and an encoded path to a synthetic file outside the published directory.

<a id="mvp-032"></a>
### MVP-032 — Restrict browser-server access

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Enforce the documented local origin, host, and serving boundaries.
- **DoD:** Unexpected Host values are rejected; arbitrary origins receive no CORS permission; no source/draft or mutation routes exist; app asset traversal fails; logs contain no response bodies or credential markers.
- **Example:** Requests for drafts/quiz.json or a source path never return those files.
- **Dependencies:** [MVP-030](#mvp-030), [MVP-031](#mvp-031)
- **References:** [Security policy](../SECURITY.md), [Security and data handling](SECURITY_AND_DATA_HANDLING.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Production HTTP checks rejected unexpected and duplicate Host headers, ignored forwarded host values, sent no CORS permission headers, and returned 404 for source, draft, and mutation requests. Asset tests verified that a built stylesheet loads and that traversal and symbolic links cannot return a synthetic private file. Captured server output contained neither the synthetic credential marker nor the approved question text.

<a id="mvp-033"></a>
### MVP-033 — Refresh packages on new requests

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Make new exports and withdrawals visible without mixing attempt versions.
- **DoD:** Reloading reflects an atomic replacement; removing a package removes it from list/detail; API responses prevent stale cross-version caching; already downloaded packages remain immutable in browser state.
- **Example:** Version 2 appears after reload while an open version 1 attempt retains version 1.
- **Dependencies:** [MVP-030](#mvp-030), [MVP-031](#mvp-031)
- **References:** [API and data contracts](API_AND_DATA_CONTRACTS.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests. The production API continued to serve version 1 while an export was staged, returned version 2 from catalogue and detail after atomic replacement, and returned an empty catalogue and a detail 404 after withdrawal. Tested no-store headers and verified that a client retaining the original response kept the complete version 1 package.

<a id="mvp-034"></a>
### MVP-034 — Show the plain quiz list

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Build the Practice quizzes page as flat rows using the approved catalogue reference.
- **DoD:** Each row shows title, product/audience context, learning goal, question count, and a Start quiz action; reviewed status is descriptive, not authenticated identity or current freshness; selecting a quiz loads its validated package once; no hero, decorative card grid, or sample-only data is shipped.
- **Example:** Reliable retries appears as a text row with its goal, Platform engineering, question count, and a blue Start quiz button.
- **Dependencies:** [MVP-030](#mvp-030), [MVP-031](#mvp-031), [MVP-061](#mvp-061)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Catalogue screen](../assets/ui-reference/01-catalogue.svg), [User journeys](USER_JOURNEYS.md), [API contract](API_AND_DATA_CONTRACTS.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium against the production server showed live synthetic catalogue fields in flat rows, loaded one approved package with a single detail request from the keyboard, returned to the catalogue, and showed the empty state after withdrawal and reload.

<a id="mvp-035"></a>
### MVP-035 — Render single-answer questions

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Render one question at a time with labelled native radio controls and in-memory selections.
- **DoD:** Question type and “Choose one answer” are visible; only one choice is selected; full-width answer rows use a blue border/pale blue selection fill; prompts and choices render as inert text; answers and explanations stay hidden until submission; navigation preserves selections; no question sidebar appears.
- **Example:** Selecting choice b replaces choice a for q-1.
- **Dependencies:** [MVP-034](#mvp-034)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Question prototype](../assets/ui-reference/prototype.html), [Content model](CONTENT_MODEL.md), [Security policy](../SECURITY.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium against the production server verified the published question order, labelled radio selection with Space and arrow keys, exactly one selected choice per question, preservation through Previous and Next, text-only rendering, hidden explanations, the selected row colors, and a full-width answer row at 390 px. The attempt used one package request and sent no answer writes.

<a id="mvp-036"></a>
### MVP-036 — Render multiple-answer questions

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Render multiple-answer questions using the approved checkbox treatment and shared attempt state.
- **DoD:** Native checkboxes allow independent selections; question type and “Select all that apply” are visible; selected rows use the same blue treatment as single answers; selections persist between questions without changing the answer key; correctness remains hidden before submission.
- **Example:** q-2 can hold selections a and c simultaneously.
- **Dependencies:** [MVP-035](#mvp-035)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Question screen](../assets/ui-reference/02-question.svg), [Content model](CONTENT_MODEL.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium against the production server verified independent checkbox selection and clearing, including Space key toggling, and confirmed that selections persist across single- and multiple-answer questions. Selected rows used the approved colors at desktop and 390 px. The browser showed no correctness feedback, sent no answer writes, and left the published answer key intact.

<a id="mvp-037"></a>
### MVP-037 — Add navigation and explicit submission

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add Previous/Next navigation, question progress, and the approved submission confirmation dialog.
- **DoD:** Previous is disabled on the first question; Next leads forward and the last question shows Submit quiz; current question and answered count are visible; every submission opens confirmation; blanks are counted and explicitly described as incorrect; Keep answering or Escape preserves choices and returns focus; confirming freezes one result and repeat submission cannot change it.
- **Example:** Submitting with one blank shows “1 unanswered question will count as incorrect”; Keep answering returns to the same selections.
- **Dependencies:** [MVP-036](#mvp-036)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Interactive prototype](../assets/ui-reference/prototype.html), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium against the production server verified question position and answered counts, disabled Previous, the final Submit quiz action, and confirmation for zero, one, and several unanswered questions. Keep answering and Escape preserved selections and restored focus, confirmation produced one locked submission even with repeat activation, and the dialog fit within 390 px. The browser sent no answers to the server.

<a id="mvp-038"></a>
### MVP-038 — Show scores and evidence after submission

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Build the simple Quiz results page using shared core scoring and expandable answer explanations.
- **DoD:** Show correct-count/total, recorded quiz context, and “Practice result · This attempt is not saved”; each question has a text Correct/Incorrect label; incorrect details start open and correct details can expand; selected/correct choices, explanation, and actual recorded path/location/version are available; evidence freshness is explicitly unchecked; no file-read link, answer upload, or persistent history is added; the result uses the attempt’s loaded package.
- **Example:** Selected [a] against correct [a,c] shows Incorrect, both answer sets, the explanation, and the recorded source location; no source body is fetched.
- **Dependencies:** [MVP-010](#mvp-010), [MVP-037](#mvp-037), [MVP-033](#mvp-033)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Results screen](../assets/ui-reference/03-results.svg), [API contract](API_AND_DATA_CONTRACTS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium against the production server verified a correct score and incorrect outcomes for partial and blank answers, the default disclosure states and keyboard expansion, and the selected answers, correct answers, explanations, and recorded evidence. The result used the loaded version after the published package was replaced and the original sources were removed. The 390 px view stayed within the viewport, and the browser made no source requests, answer uploads, or history writes.

<a id="mvp-039"></a>
### MVP-039 — Verify keyboard and safe-text rendering

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Verify keyboard, screen-reader cues, narrow-layout usability, and safe rendering for the approved learner flow.
- **DoD:** Both types complete with keyboard alone; headings, fieldset/legend, labelled inputs, skip link, visible focus, and at least 44 px targets are present; dialogs keep focus and restore it on cancellation; results are announced; text remains usable at 200% zoom and 390 px width without horizontal page scrolling; HTML/script fixtures stay inert; correctness does not depend on colour.
- **Example:** A prompt containing a script tag displays literally without executing.
- **Dependencies:** [MVP-038](#mvp-038)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Mobile screen](../assets/ui-reference/04-mobile-question.svg), [Security policy](../SECURITY.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests. Chromium 161 completed both question types using the keyboard alone at 390 px and at native 200% browser zoom. Checks covered the skip link, labelled groups, visible focus, 44 px targets, dialog focus cycling and restoration, and the score description on the focused results heading in the browser accessibility tree. Synthetic HTML and script text rendered literally, long evidence paths wrapped, and correctness was conveyed in text. See the [keyboard, zoom, and safe-text checks](TEST_PLAN.md#keyboard-zoom-and-safe-text-checks).

<a id="mvp-040"></a>
### MVP-040 — Add the complete browser acceptance flow

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Automate the approved list-to-result flow and its critical interaction and evidence-version cases with Playwright.
- **DoD:** Chromium covers list, both question types, preserved navigation state, cancellation/confirmation, blank-answer scoring, expandable results, and retake; negative exact-set cases pass; production retry controls call the real API; network checks show no answer upload or source-file fetch; an open attempt retains its package through a new export; reference-only selectors and synthetic preview plumbing are absent.
- **Example:** Cancel a submission with one blank, finish that question, submit, inspect an explanation, and retake with empty selections; a separate open-version case finishes against contentVersion 1 after version 2 is exported.
- **Dependencies:** [MVP-033](#mvp-033), [MVP-039](#mvp-039), [MVP-062](#mvp-062), [MVP-063](#mvp-063), [MVP-064](#mvp-064)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Test plan](TEST_PLAN.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** `npm run check` passed all 247 tests and `npm run test:e2e` passed 14 Chromium tests across desktop and 390 px projects. The production suite covers both question types, cancellation and submission, blank and non-matching answer sets, evidence expansion, retake, actual API retries, and retention of the loaded version across replacement. Network assertions allow only reads to the application and quiz endpoints.

<a id="mvp-061"></a>
### MVP-061 — Build the simple learner page shell

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Create the shared page layout and small set of CSS tokens from the approved v2 reference.
- **DoD:** White page, black header with white Quiz label, blue actions/focus, grey dividers, and Arial/Helvetica are implemented; page headings are 27–30 px; controls have 4 px corners; main/question containers cap at 1000/900 px including gutters; 600 px breakpoint applies 20 px gutters; no hero, gradients, decorative icons, or sidebar is introduced.
- **Example:** At 1440 px, the quiz list sits in a centred narrow content area; at 390 px, its controls remain within the page gutters.
- **Dependencies:** [MVP-001](#mvp-001)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Gallery](../assets/ui-reference/index.html)
- **Completion evidence:** Chromium verified the centred 1000 px catalogue and 900 px selected-quiz layout at desktop width, 20 px gutters and no horizontal overflow at 390 px, and visible keyboard focus and 44 px Start quiz targets. The production browser bundle is served by the existing local server.

<a id="mvp-062"></a>
### MVP-062 — Implement loading, empty, and load-error states

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add the three plain status treatments shown in the prototype, backed by actual catalogue/detail requests.
- **DoD:** Pending loads show status without a fake timer; an empty list explains that reviewed content must be exported; failures offer a real retry; a withdrawn/missing quiz offers return to the list; states do not show stale question content as current or discard an existing loaded attempt; no simulated catalogue or sample fallback is used in production.
- **Example:** When the catalogue request fails, Try again retries that request; a successful empty response shows No quizzes available.
- **Dependencies:** [MVP-034](#mvp-034), [MVP-031](#mvp-031)
- **References:** [Prototype state previews](../assets/ui-reference/prototype.html), [API contract](API_AND_DATA_CONTRACTS.md)
- **Completion evidence:** The Chromium suite observed loading for pending requests, catalogue and quiz error recovery through the real API, return to the list after a withdrawal, and reload from an empty catalogue. A failed retake preserved the loaded result until a retry succeeded.

<a id="mvp-063"></a>
### MVP-063 — Confirm leaving an attempt and reset on retake

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Wire the header/All quizzes navigation and Try again result action to the approved in-memory lifecycle.
- **DoD:** In-app navigation away from an answered, unsubmitted attempt asks before discarding; cancellation preserves selections and current question; confirmation clears the attempt and returns to the list; Try again starts at question one with blank choices and cleared result; a new attempt loads one package version; reload/close limitations are stated without promising recovery or storage.
- **Example:** Clicking All quizzes after selecting an answer offers a leave confirmation; cancelling keeps the answer, while Try again after results starts a fresh quiz.
- **Dependencies:** [MVP-037](#mvp-037), [MVP-038](#mvp-038)
- **References:** [UI design guide](../assets/ui-reference/README.md), [Interactive prototype](../assets/ui-reference/prototype.html), [API contract](API_AND_DATA_CONTRACTS.md)
- **Completion evidence:** Chromium verified that cancelling the leave dialog preserves the current question, selections, and focus. Confirming returns to the catalogue. Retake fetches the package once, clears the result and selections, and starts from question one.

<a id="mvp-064"></a>
### MVP-064 — Check visual parity on desktop and mobile

- [x] **Status:** Complete.
- **Owner:** Developer and UI reviewer
- **Description:** Compare the implemented learner screens with the approved SVG compositions and responsive HTML behavior.
- **DoD:** Capture and review catalogue, question, results, and status states at 1440 px and 390 px widths; verify the 600 px layout change, long prompts/source paths, 200% zoom, selected controls, and visible focus; confirm simple typography, flat rows, white/black/blue palette, and no question sidebar; record accepted differences and fix material mismatches; screenshots use only synthetic content.
- **Example:** A long source path wraps on the mobile results page without moving the Try again control outside the viewport.
- **Dependencies:** [MVP-039](#mvp-039), [MVP-062](#mvp-062), [MVP-063](#mvp-063)
- **References:** [Design guide](../assets/ui-reference/README.md), [Desktop catalogue](../assets/ui-reference/01-catalogue.svg), [Desktop question](../assets/ui-reference/02-question.svg), [Results](../assets/ui-reference/03-results.svg), [Mobile question](../assets/ui-reference/04-mobile-question.svg)
- **Completion evidence:** Reviewed synthetic Chromium screenshots of the catalogue, question, results, and status states at 1440 px and 390 px. Verified the 600 px gutter breakpoint, selected rows and focus, long prompt and source-path wrapping, and native 200% zoom. Narrow catalogue actions and result columns stack, and status messages use the shared catalogue shell. See the [visual checks](TEST_PLAN.md#learner-journey-and-api-tests).

## M4 — Try and operate

<a id="mvp-041"></a>
### MVP-041 — Create the offline demo command

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Prepare an isolated synthetic workspace and launch a ready quiz.
- **DoD:** npm run demo works with no model credentials or private inputs; starts on the approved Practice quizzes list using real validated synthetic packages; fixture review records are labelled synthetic and runtime hashes are correct; never overwrites user files; prints local URL and stop instructions; no reference-screen selector ships.
- **Example:** A new contributor completes the retry quiz without configuring an AI tool.
- **Dependencies:** [MVP-026](#mvp-026), [MVP-027](#mvp-027), [MVP-040](#mvp-040)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Generation workflow](CONTENT_GENERATION_WORKFLOW.md), [UI design guide](../assets/ui-reference/README.md), [Security policy](../SECURITY.md)
- **Completion evidence:** `npm run check` passed all 248 tests. The demo integration test verified the approved synthetic packages, current source hashes, and workspace cleanup on SIGINT while preserving an existing configuration file. `npm run demo` also ran with npm offline mode and a credential-free environment. Chromium completed both question types with a 2/2 score using only loopback requests, and Ctrl+C removed the demo workspace.

<a id="mvp-042"></a>
### MVP-042 — Add two more synthetic quiz topics

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Extend the sample library with two independent engineering learning goals.
- **DoD:** Together with retry-runbook there are three documented synthetic topics; each has both question types and validated evidence; fixture regeneration preserves portability of the checkout.
- **Example:** A deployment rollback quiz and an incident handoff quiz appear beside retry-runbook.
- **Dependencies:** [MVP-041](#mvp-041)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 248 tests. Demo startup verified both question types, synthetic review labels, and current recorded evidence for all three packages. Chromium completed all three quizzes at 2/2 and opened their evidence in two independently generated offline workspaces. The [topic library](../examples/synthetic-topics/README.md) documents each learning goal and source.

<a id="mvp-043"></a>
### MVP-043 — Create hashed backup snapshots

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Back up only the selected working content to the operator-approved destination.
- **DoD:** Destination is required and outside project/source roots; manifest hashes and UTC/project snapshot ID are recorded; atomic finalization is used; required standalone Markdown is included; credentials, histories, logs, and full Git repos are excluded.
- **Example:** A snapshot contains reviewed JSON and selected standalone retry.md but no .env.
- **Dependencies:** [MVP-012](#mvp-012), [MVP-013](#mvp-013), [MVP-026](#mvp-026)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Deployment runbook](DEPLOYMENT_RUNBOOK.md), [Security policy](../SECURITY.md)
- **Completion evidence:** `npm run check` passed all 251 tests. The root backup command produced a finalized snapshot with independently verified hashes, a UTC/project snapshot ID, selected standalone Markdown, and recorded Git commits. Synthetic cases verified that Git files, credentials, and logs are excluded, unsafe destinations are rejected, and a failed backup removes its temporary directory and preserves the previous snapshot.

<a id="mvp-044"></a>
### MVP-044 — Restore snapshots into an empty workspace

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Verify snapshot contents before safely restoring files.
- **DoD:** Hashes are checked before writing; absolute/traversal/symlink entries fail; existing workspace/source files are never overwritten; standalone originals go to recovery; restored valid packages load without source access.
- **Example:** A tampered snapshot fails without partially restoring content.
- **Dependencies:** [MVP-043](#mvp-043), [MVP-029](#mvp-029)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Deployment runbook](DEPLOYMENT_RUNBOOK.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** `npm run check` passed all 270 tests. The root restore command recovered a synthetic snapshot to a new workspace, and the restore API accepted an existing empty directory. Tests rejected altered hashes, unsafe paths, missing files, and symlinks without writing a partial workspace. Existing project and source files were preserved. A Chromium attempt scored 2 of 2 and displayed evidence from the restored package with the original sources offline.

<a id="mvp-045"></a>
### MVP-045 — Apply backup schedule and retention

- [x] **Status:** Complete.
- **Owner:** Developer
- **Description:** Add the selected backup reminder/policy without making failed backups look successful.
- **DoD:** Export and upgrade instructions trigger or explicitly require backup; only five latest successful snapshots are retained by default; failed snapshots never count; organization retention overrides are documented; pruning is confined to this project’s finalized snapshots.
- **Example:** A sixth successful snapshot expires only the oldest eligible snapshot for the same project.
- **Dependencies:** [MVP-043](#mvp-043), [MVP-044](#mvp-044)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Deployment runbook](DEPLOYMENT_RUNBOOK.md)
- **Completion evidence:** `npm run check` passed all 274 tests. A sixth successful backup pruned only the oldest verified snapshot for the project. Tests preserved snapshots belonging to another project with the same directory label, plus corrupt, incomplete, and linked entries. The root CLI exercised the retention override, the export reminder, the backup lock failure, and the warning when retention could not finish after finalization. The deployment runbook requires a backup before upgrades.

<a id="mvp-046"></a>
### MVP-046 — Run the native OS CI matrix

- [ ] **Status:** Workflow implemented. Native run evidence pending.
- **Owner:** Developer
- **Description:** Add native Ubuntu and macOS jobs for install, validation, build, and browser flow.
- **DoD:** Jobs use pinned toolchain, lockfile installs, and available native runners; core/CLI checks, boundary fixtures, and Chromium flow pass; OS-specific sandbox probes have reproducible evidence; unsupported environments are not claimed supported.
- **Example:** A pull request runs the same digest and source-selection fixtures on Linux and macOS.
- **Dependencies:** [MVP-002](#mvp-002), [MVP-020](#mvp-020), [MVP-040](#mvp-040), [MVP-044](#mvp-044)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** The [Native CI workflow](../.github/workflows/native-ci.yml) passed actionlint. On Debian 12 x86-64, `npm run check` passed all 274 tests, and a clean `npm ci` install passed all 14 Chromium tests. The Ubuntu Base archive matched its pinned digest. Hosted Ubuntu 24.04 and macOS 15 job results and the manual Lima VZ boundary evidence remain pending.

<a id="mvp-047"></a>
### MVP-047 — Write and exercise the installation guide

- [ ] **Status:** Guide written and exercised on Debian. Native release-target walkthroughs pending.
- **Owner:** Developer
- **Description:** Replace planned commands with verified steps for the supported releases.
- **DoD:** Clean-checkout install, collect, draft validation, review, export, change check, start/stop, backup, and restore are exercised on each supported OS; real versions and limitations are recorded; README and runbook agree.
- **Example:** A second person follows the guide through restore without maintainer intervention.
- **Dependencies:** [MVP-041](#mvp-041), [MVP-045](#mvp-045), [MVP-046](#mvp-046)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Deployment runbook](DEPLOYMENT_RUNBOOK.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** README and the [deployment runbook](DEPLOYMENT_RUNBOOK.md#install-from-a-clean-checkout) now share the pinned installation and synthetic walkthrough. A clean Debian 12 x86-64 checkout at `ab43c8b` exercised install, collect, stage, draft validation, review preview and cancellation, reviewed validation and export using labelled synthetic approval fixtures, source-change reporting, server start/stop, backup, and restore. Chromium 161.0.8219.4 completed the restored quiz with the original sources offline. `npm run check` passed all 274 tests. A human review confirmation and independent operator walkthrough on each release target remain pending, along with native CI evidence from MVP-046.

## M5 — Pilot

<a id="mvp-048"></a>
### MVP-048 — Prepare the pilot protocol and private results template

- [ ] **Status:** Protocol and template prepared. MVP-047 release-target walkthroughs pending.
- **Owner:** Pilot coordinator
- **Description:** Create a repeatable two-week trial script and measurement sheet.
- **DoD:** Template captures installation/generation time, review minutes, rejected/accepted counts, completion, evidence finding, and safety failures; defines six learner sessions and median calculation; script follows Practice quizzes → Start quiz → answers → confirmation → results/evidence with desktop and phone-width observation; contains no real source bodies.
- **Example:** A session records whether a learner located evidence without assistance.
- **Dependencies:** [MVP-047](#mvp-047)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md), [UI design guide](../assets/ui-reference/README.md)
- **Completion evidence:** The [pilot protocol](PILOT_PROTOCOL.md) and [blank private results template](PILOT_RESULTS_TEMPLATE.md) define the two-week schedule, six same-machine learner sessions across desktop and phone widths, timing and review counts, safety checks, and release criteria. A synthetic data dry run verified the separate completion and evidence denominators and the median calculation. All 274 repository tests and 14 Chromium tests passed. The artifacts contain no real trial records. The pilot remains gated by [MVP-047](#mvp-047).

<a id="mvp-049"></a>
### MVP-049 — Confirm three pilot teams and reviewers

- [ ] **Status:** Confirmation handoff prepared. Readiness and team commitments pending.
- **Owner:** Pilot coordinator
- **Description:** Arrange the agreed same-machine trial and permitted source sets.
- **DoD:** Three teams explicitly accept the handoff; each has a creator, different reviewer, and two learners; source/model permission and backup destination are recorded privately; failure to recruit triggers the documented scope reassessment.
- **Example:** Team A schedules two learners on the creator’s local workstation.
- **Dependencies:** [MVP-048](#mvp-048)
- **References:** [Review decisions](MVP_REVIEW_DECISIONS.md), [Security policy](../SECURITY.md)
- **Completion evidence:** The [team confirmation handoff](PILOT_TEAM_CONFIRMATION.md) provides a draft invitation, acceptance and role checks, and a decision for a recruitment shortfall. The [blank private results template](PILOT_RESULTS_TEMPLATE.md#team-confirmation-and-scheduling) records both session slots, approval statuses, and private evidence references for each team. Local links and the three blank team rows were verified, and `npm run check` passed all 274 tests. The private commitment record has not been verified. The synthetic acceptance flow remains a prerequisite for the live pilot.

<a id="mvp-050"></a>
### MVP-050 — Prepare each team’s ten-question quiz

- [ ] **Status:** Ten-question rehearsal drafts prepared for all three demo teams. Real pilot review and export pending.
- **Owner:** Creator and independent reviewer
- **Description:** Run the real source-to-approved-content workflow with engineering review.
- **DoD:** Each of three teams exports ten approved questions containing both types; every answer has checked evidence; creator/reviewer separation is recorded; approved/rejected and elapsed review measurements are retained privately.
- **Example:** A reviewer rejects an unsupported distractor before the quiz reaches learners.
- **Dependencies:** [MVP-049](#mvp-049)
- **References:** [Three-team quiz rehearsal](../examples/pilot-teams/README.md), [Generation workflow](CONTENT_GENERATION_WORKFLOW.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** The rehearsal generator prepares and validates ten sourced draft questions of both types for each demo team. The interactive CLI displayed a review candidate and its cited evidence for each team without recording a decision. `npm run check` passed all 275 tests, including validation of the three drafts and rejection of export without approval. Real team commitments, independent reviews, exports, and private review measurements remain pending.

<a id="mvp-051"></a>
### MVP-051 — Execute pilot sessions and source-change checks

- [ ] **Status:** Synthetic rehearsal implemented. Live pilot sessions pending.
- **Owner:** Pilot coordinator
- **Description:** Observe learners and run the agreed changed-source scenarios.
- **DoD:** At least six learner sessions are recorded; all dependent fixture questions are reported after evidence edits; approval/export safety gates are checked; no private material enters public reports.
- **Example:** A learner completes the quiz, locates evidence, and the creator identifies questions affected by a subsequent edit.
- **Dependencies:** [MVP-050](#mvp-050)
- **References:** [Synthetic rehearsal](PILOT_PROTOCOL.md#run-the-synthetic-rehearsal), [Review decisions](MVP_REVIEW_DECISIONS.md), [Test plan](TEST_PLAN.md)
- **Completion evidence:** All six synthetic attempts passed on desktop and at 390 CSS px using the existing published demo topics. Each attempt verified answer controls, submission, results, and evidence location. Source checks reported `q-1` and `q-2` for the changed runbook cited directly and through the linked process, and exactly `q-1` when the changed file was cited only through the linked process. The export safety checks confirmed draft and rejected question exclusion, blocked stale evidence and mismatched approvals, and preserved the previous valid package on failure. All 275 repository tests and 20 Chromium tests passed. No human learner results were recorded. The live pilot remains blocked on [MVP-050](#mvp-050).

<a id="mvp-052"></a>
### MVP-052 — Record the pilot release decision

- [ ] **Status:** Public release hold recorded. Live evidence and product owner sign-off pending.
- **Owner:** Product owner
- **Description:** Compare observations with the selected targets and assign bounded fixes.
- **DoD:** All three teams complete authoring/review; target is at least 5/6 unassisted completions and evidence lookups plus median review at most three minutes/accepted question; any unsafe publication blocks release; missed targets create small fix tasks and reruns before acceptance.
- **Example:** Four of six unassisted completions produces a usability fix and repeat sessions, not a pass.
- **Dependencies:** [MVP-051](#mvp-051)
- **References:** [Pilot release decision](PILOT_RELEASE_DECISION.md), [Review decisions](MVP_REVIEW_DECISIONS.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** The decision record compares the available synthetic checks with each pilot gate and assigns owners and evidence requirements for reassessment. Native installation walkthroughs, three verified team exports, six observed human sessions, and private review and safety measurements remain pending. Decision links and threshold examples were checked, and `npm run check` passed all 275 tests.

## M6 — Release and adoption

<a id="mvp-053"></a>
### MVP-053 — Add the project license and attribution

- [ ] **Status:** License and notices prepared. Owner confirmation pending.
- **Owner:** Repository owner
- **Description:** Prepare the selected Apache-2.0 license and third-party notices.
- **DoD:** Full license is present; owner confirms copyright for project/synthetic content; reused assets/code preserve required notices; no unverified ownership is asserted.
- **Example:** A bundled icon has a recorded source and its required attribution.
- **Dependencies:** [MVP-001](#mvp-001)
- **References:** [Project license](../LICENSE), [Project notice](../NOTICE), [Third-party notices](../THIRD_PARTY_NOTICES.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** The complete Apache-2.0 text matches the published Apache Software Foundation copy. Attribution records the UI design reference and dependency licenses. The browser build preserves project, Vite, React, React DOM, and Scheduler notices and references them from its JavaScript. `npm run check` passed all 276 tests, including serving and verifying the notices. Repository owner confirmation of the copyright holder and release authority for the project code and synthetic examples remains pending.

<a id="mvp-054"></a>
### MVP-054 — Write a contributor walkthrough

- [ ] **Status:** Contributor guide written. Native installation evidence from MVP-047 pending.
- **Owner:** Maintainer
- **Description:** Make one small improvement reproducible for an outside contributor.
- **DoD:** CONTRIBUTING explains setup, checks, schema compatibility, and PR expectations; one end-to-end task adds a synthetic question through validation; no private content or provider subscription is required.
- **Example:** A contributor adds q-3 and runs the fixture validation commands.
- **Dependencies:** [MVP-047](#mvp-047)
- **References:** [Contributor guide](../CONTRIBUTING.md), [Delivery plan](MVP_DELIVERY_PLAN.md), [Security policy](../SECURITY.md)
- **Completion evidence:** A clean Debian 12 checkout at `3d504fa` followed the contributor guide, added the synthetic `handoff-q-2` draft question, and passed source-aware validation and all 13 fixture tests. Changing its heading to a nonexistent location correctly failed validation. `npm run check` passed all 276 tests in both the patched clean checkout and the shared workspace. The native installation walkthroughs tracked in MVP-047 are still pending.

<a id="mvp-055"></a>
### MVP-055 — Add issue and pull-request templates

- [ ] **Status:** Templates implemented. GitHub rendering and MVP-054 prerequisite pending.
- **Owner:** Maintainer
- **Description:** Capture enough context for actionable bug reports and changes.
- **DoD:** Bug form requests version, OS, expected/actual behavior and synthetic reproduction; feature form asks for a concrete need; PR template requests relevant validation; all discourage secrets/private evidence.
- **Example:** A scoring bug report includes a synthetic answer set instead of a company quiz.
- **Dependencies:** [MVP-054](#mvp-054)
- **References:** [Bug form](../.github/ISSUE_TEMPLATE/bug-report.yml), [Feature form](../.github/ISSUE_TEMPLATE/feature-request.yml), [Pull request template](../.github/pull_request_template.md), [Security policy](../SECURITY.md)
- **Completion evidence:** Both issue forms passed local validation against the SchemaStore GitHub issue forms schema. Required fields, contributor links, and the pull request validation section were checked. The bug form's example scored one of two using the synthetic retry quiz and production scoring. `npm run check` passed all 276 tests. Hosted rendering remains to be verified on GitHub's default branch.

<a id="mvp-056"></a>
### MVP-056 — Verify a private vulnerability-reporting route

- [ ] **Status:** Security policy and verification runbook prepared. Owner-side confirmation pending.
- **Owner:** Repository owner
- **Description:** Complete the currently unverified reporting setup.
- **DoD:** Owner enables and tests GitHub private reporting or a monitored private contact; SECURITY.md identifies the verified route and supported-release policy; no private disclosure details appear in public tests.
- **Example:** The repository’s private reporting action is available to an outside reporter.
- **Dependencies:** [MVP-053](#mvp-053)
- **References:** [Security policy](../SECURITY.md), [Reporting verification runbook](SECURITY_REPORTING_RUNBOOK.md), [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** The security policy now records that no release is supported and that private intake verification is pending. The unauthenticated GitHub repository and reporting status checks returned HTTP 404, so the repository settings remain unverified. The runbook defines an outside-reporter test and maintainer acknowledgment for either intake route. Policy links were checked and `npm run check` passed all 276 tests. Route selection and the private delivery test remain pending.

<a id="mvp-057"></a>
### MVP-057 — Record a public synthetic demonstration

- [ ] **Status:** Synthetic screenshots and recording prepared. Native installation evidence from MVP-047 pending.
- **Owner:** Maintainer
- **Description:** Produce concise release media from the working sample workflow.
- **DoD:** Screenshot and short recording show the approved black/white/blue list, question, results/evidence flow, plus review/source-edit/affected-ID steps; visible paths and content are synthetic; no designer-preview selector appears; README explains optional AI and local data boundaries; no announcement is posted by this task.
- **Example:** The recording changes retry.md and shows q-1 in the impact report.
- **Dependencies:** [MVP-042](#mvp-042), [MVP-047](#mvp-047)
- **References:** [Synthetic demo media](../assets/demo/README.md), [Delivery plan](MVP_DELIVERY_PLAN.md), [UI design guide](../assets/ui-reference/README.md), [Security policy](../SECURITY.md)
- **Completion evidence:** Three screenshots and a 34-second WebM capture the production catalogue, questions, confirmation, and results with evidence. The recording includes the real `q-2` review preview and a source edit that reports `q-1` and `q-2`. The earlier published package remained unchanged. Visual inspection confirmed synthetic paths and no designer-preview controls. The README explains optional AI and local data boundaries. `npm run check` passed all 276 tests. No announcement was posted. Native installation evidence remains pending under [MVP-047](#mvp-047).

<a id="mvp-058"></a>
### MVP-058 — Audit the release candidate and draft its notes

- [ ] **Status:** Candidate audited and notes drafted. Public release remains on hold.
- **Owner:** Release owner
- **Description:** Assemble evidence for v0.1 without publishing.
- **DoD:** Changelog states implemented features and known limits; fresh checkout passes documented commands; public samples and artifacts are checked for sensitive data; M1–M5 gates and reporting/license/contribution checks are linked; unresolved blockers prevent release.
- **Example:** Release notes state that scores are self-check results and Windows is not yet supported.
- **Dependencies:** [MVP-052](#mvp-052), [MVP-053](#mvp-053), [MVP-055](#mvp-055), [MVP-056](#mvp-056), [MVP-057](#mvp-057)
- **References:** [Draft changelog](../CHANGELOG.md), [Release-candidate audit](RELEASE_CANDIDATE_AUDIT.md), [Delivery plan](MVP_DELIVERY_PLAN.md), [Security policy](../SECURITY.md)
- **Completion evidence:** Clean Debian 12 checkout `5b92358` passed the locked install, all 276 repository tests, all 20 Chromium tests, and the synthetic authoring, export, source-change, backup, and restore walkthrough. Review of public samples identified four missing temporary source-root entries across the three checked-in synthetic packages. The audit records that finding and the unresolved native, pilot, ownership, reporting, and hosted verification gates. No release was published.

<a id="mvp-059"></a>
### MVP-059 — Publish the reviewed v0.1 release

- [ ] **Status:** To do.
- **Owner:** Repository owner
- **Description:** Perform the public release after the release owner authorizes the candidate.
- **DoD:** Authorized tag matches the reviewed commit; release artifacts/notes match checksums and documented install; downloads are smoke-tested; date and acceptance evidence are recorded; no GitHub-star count is represented as guaranteed.
- **Example:** v0.1.0 points to the same commit exercised in the final installation check.
- **Dependencies:** [MVP-058](#mvp-058)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md)
- **Completion evidence:** Pending.

<a id="mvp-060"></a>
### MVP-060 — Review early adoption feedback

- [ ] **Status:** To do.
- **Owner:** Product owner
- **Description:** Record a lightweight post-release follow-up without application telemetry.
- **DoD:** Owner reviews voluntary reports of successful installs, returning teams, and contributor blockers; results inform the next backlog; private reports stay private; external outreach requires separate authorization.
- **Example:** A recurring same-machine handoff complaint becomes evidence for the v0.2 portable-bundle work.
- **Dependencies:** [MVP-059](#mvp-059)
- **References:** [Delivery plan](MVP_DELIVERY_PLAN.md), [Security and data handling](SECURITY_AND_DATA_HANDLING.md)
- **Completion evidence:** Pending.

## Outside v0.1

Portable learner bundles and static public demos of those bundles belong to v0.2. Accounts, shared hosting, databases, remote connectors, browser authoring, saved attempts, built-in model providers, and automated external announcements are not acceptance criteria for this backlog. Create separate scoped tasks only when the roadmap trigger and required architecture decisions are satisfied.
