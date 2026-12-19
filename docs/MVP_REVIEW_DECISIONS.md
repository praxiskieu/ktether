# MVP review decisions

These implementation rules resolve the architecture review findings. They refine the existing one-machine scope. They describe required behavior, not features already implemented. `CONTENT_MODEL.md` owns record fields; `API_AND_DATA_CONTRACTS.md` owns export and serving behavior.

## Approval tied to reviewed content

The local review tool prepares a candidate `review.contentDigest` for the reviewer to inspect with the question. The reviewer checks that exact content and explicitly records `status: "approved"`, a nonempty `reviewerName`, and `reviewedAt` (UTC RFC 3339). The agent must not create approval records. The tool must not refresh a digest while preserving an existing approval.

Define the digest as `sha256:` followed by lowercase hexadecimal SHA-256 of the UTF-8 RFC 8785 canonical JSON representation of this object:

- `question`: the complete question object excluding its `review` member.
- `topic`: the complete topic object.
- `engineeringProcess`: the linked process object, or `null` when absent.
- `sources`: all source file records cited by the question or linked process, deduplicated by ID and sorted by ID.

Array order within question, topic, and process objects is preserved. An added field in these objects changes the digest. Workflow and generation metadata are outside this digest. Each source reference version must match its source record. This ties approval to prompt, choices, answers, explanation, evidence, and learning context. Edited content requires a new explicit review; export rejects a missing or mismatched digest with `approval_content_changed`. A tool that edits reviewed content clears approval. Validation of a manually edited file fails without silently rewriting it.

Use `computeReviewedContentDigest(document, questionId)` from `@quiz/core/review-digest` in the Node.js CLI or server after schema and relationship validation. It returns the candidate digest using only recorded JSON and leaves the review record untouched. Source IDs are sorted by UTF-16 code units so ordering is independent of the machine's locale. Use the [package-only gate](API_AND_DATA_CONTRACTS.md#package-only-server-validation) to verify existing approvals.

The interactive `review --apply` command records one decision after the operator enters the confirmation token. It acquires a per-file lock, compares the current working file with the previewed revision, and revalidates cited evidence before replacing the file. A concurrent write or intervening edit requires a new preview and confirmation.

This is an accidental-edit check. A local user can recompute the digest or change a reviewer name; it is not a signature or proof of an independent reviewer. The MVP does not enforce a second reviewer. For the real-content pilot, the reviewer must be a different engineer from the creator; the pilot coordinator verifies this manually. Self-review is allowed for synthetic examples and personal practice, labelled as such.

## File identity and freshness

Every collected file has `version: "sha256:<64 lowercase hex characters>"`, calculated over the exact bytes read, including Git working-tree files. Git files additionally record `gitCommit` as the repository HEAD commit, or `null` for a repository with no commit. `kind` is `git` for files in a selected Git repository and `markdown` for standalone Markdown. A path and repository commit alone do not identify reviewed bytes.

Generation uses the bytes matching the manifest. If files change between collection and agent input, recollect before drafting. The reviewer checks the recorded bytes. Export rereads every referenced file and requires its fingerprint to match both the manifest and references. A mismatch or missing file blocks the whole export and preserves the prior package. Recollect changed evidence and review affected questions again, even when their wording is unchanged. A Git commit change without a file-byte change does not by itself invalidate evidence.

The change check reports changed, missing, and unreadable sources and all questions that depend on them, including through a linked engineering process. It must not silently update recorded versions. Existing published packages remain usable against their recorded versions; the server does not monitor live sources. The learner UI states that evidence reflects the recorded version and is not checked for current freshness. The operator can withdraw an obsolete quiz by removing its published package; refresh the server index on reload. This does not remove a package already loaded in a browser attempt.

## Source selection rules

- Resolve configured roots to canonical absolute paths. A selected file is allowed individually; a selected directory allows regular descendants subject to exclusions. Store paths relative to the selected root with an explicit `rootId`; source-set root records contain `id` and the local absolute `path`. Recheck containment when opening files. Root IDs distinguish identical relative paths in different repositories.
- Reject symlink roots and skip symlink descendants; never follow symlinks during collection. Reject explicit selection of nonregular files, excluded paths, or unsupported content. Report skipped file counts without logging file bodies.
- Accept UTF-8 text only. Default allowed extensions are `.md`, `.mdx`, `.txt`, `.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.go`, `.java`, `.rs`, `.json`, `.yaml`, `.yml`, `.toml`, and `.sql`. Additional text extensions require explicit configuration recorded as `sourceSet.collectionConfig.additionalExtensions`. Record the limits as `maxFileBytes`, `maxFiles`, and `maxTotalBytes` in that object; version 1 uses the fixed limits below.
- Always exclude `.git`, `.env` and `.env.*`, `.aws`, `.ssh`, private key files (`*.pem`, `*.key`), `node_modules`, `vendor`, `dist`, `build`, and the quiz working/output directories. Respect Git ignore rules inside repositories. These exclusions do not prove that selected text contains no secrets; the creator still inspects the file list.
- Initial limits: 1 MiB per file, 200 files, and 20 MiB total selected bytes. Exceeding a limit fails collection with an actionable error; never silently truncate evidence. These are MVP product limits to validate during the pilot.
- Source references use either a nonempty unique Markdown heading (exact heading text without heading markers) or a 1-based inclusive `lineStart`/`lineEnd` pair within the recorded file. Ambiguous headings require line ranges. If both forms are supplied, both must resolve to the same section. Non-Markdown files use line ranges. Validators confirm locations, while reviewers assess whether those locations support the answer.

The collector and chosen AI tool must enforce the same selected-file boundary. Passing a manifest in a prompt alone does not restrict a tool's filesystem access. Document the chosen agent's restricted access setup before using private inputs.

## Validation boundaries

Authoring/export validation reads the selected sources, checks locations and current fingerprints, verifies approval digests, and validates all IDs and answer rules. One invalid approved question blocks the export; drafts and rejected questions are filtered out. Export writes a complete package atomically. Choice IDs are unique within each question; record IDs are unique within their record type in the package.

Server validation reads only the package: supported schema, field types, relationships, answer rules, recorded reference consistency, and approval digests. It must not open a source path or require original sources to exist. The server accepts only packages from its configured published directory; it does not authenticate their origin. Missing original sources block a later export, not use of an otherwise valid published package.

## Resolved implementation and pilot decisions

The architecture decisions below are selected for implementation. Their acceptance checks remain delivery work; none is evidence of a working application. The delivery contract is [MVP delivery plan](MVP_DELIVERY_PLAN.md).

| Decision | Selected approach | Completion evidence |
| --- | --- | --- |
| Schemas and canonicalization | JSON Schema 2020-12 for draft, reviewed, and published records; shared Ajv validation and RFC 8785 canonicalization in `packages/core` | Schemas, both question types, malformed fixtures, and CLI/server parity checks pass |
| Runtime and tooling | TypeScript, Node.js 26 LTS, npm 11 workspaces; commit a lockfile and pin exact toolchain/dependency versions in the implementation PR | Clean `npm ci`, build, and tests on the selected CI matrix |
| Initial supported environment | Ubuntu 24.04 and macOS 14 or later, with Chromium learner flow; Windows/WSL remains community tested until CI is added | Native OS CI plus one manual install/restore on each supported OS; only exercised versions appear in release support claims |
| App and content storage | Modular local application: shared core, CLI, Fastify server, React/Vite UI; JSON files; no database | Full synthetic create/review/export/quiz/change-check flow |
| CLI and port | Repository-local npm commands defined in the delivery plan; server `127.0.0.1:4317`, overridable with `--port`; fail clearly if busy | Smoke test of every documented command from a clean checkout |
| Examples and AI | Ship a synthetic retry-runbook source set, draft and approved examples with both question types, versioned agent instructions, and an offline demonstration | Demo runs without AI credentials or private sources; fresh review metadata and digests are reproducible |
| Private-source agent boundary | Default to a staged directory containing only selected, fingerprinted bytes; permit private drafting only with a documented agent sandbox denying other filesystem paths and networking, using an approved local model | Boundary test with an unselected dummy-secret fixture; external AI requires a separately documented organization-approved adapter |
| Pilot handoff | Same machine for v0.1, explicitly scheduled with pilot learners; portable learner bundles enter v0.2 | Three pilot teams accept the handoff; inability to recruit on this basis triggers the v0.2 decision before broader launch |
| Reviewer policy | Independent engineer for real-content pilot; self-review allowed for synthetic examples and personal use | Coordinator records creator/reviewer separation for every real pilot quiz; no identity-authentication claim |
| Backup | Required operator-provided directory outside project and original source roots, on an approved separate device or managed backup volume; fail backup if absent | Manifest with hashes, atomic snapshot, and successful restore to a new workspace on each supported OS |
| Public source license | Apache-2.0 for newly authored project code and synthetic examples | License and copyright ownership recorded before public release; third-party components retain their own notices |

## Pilot decision

Run a two-week pilot after the synthetic acceptance flow passes: three engineering teams, one creator and a separate reviewer per team, at least two learners per team, and a ten-question quiz containing both supported types. One creator can also be a learner. Use only sources permitted for the chosen tool. Record measurements manually in a private local report; no application telemetry is added.

Targets are delivery hypotheses, not measured results: all three teams finish authoring and review; at least five of six learners complete without maintainer intervention; at least five of six locate evidence for an answer; median review time is at most three minutes per accepted question; every changed-file fixture reports all dependent questions; no draft, rejected, stale-at-export, or digest-mismatched question is published. Record installation and generation time separately. Any unsafe publication blocks release. Missed usability targets require fixes and another trial; they do not justify hiding failed observations.

These selected targets replace the earlier plan to wait until after the first trial to set numbers. Reassess them using recorded trial results.

Use the [pilot protocol](PILOT_PROTOCOL.md) to run the trial and complete a private copy of the [blank results template](PILOT_RESULTS_TEMPLATE.md).

The [pilot release decision](PILOT_RELEASE_DECISION.md) records the current gate assessment and the evidence needed for reassessment.
