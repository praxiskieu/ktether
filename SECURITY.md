# Security policy

Ktether's security requirements are documented in [Security and data handling](docs/SECURITY_AND_DATA_HANDLING.md) and [MVP review decisions](docs/MVP_REVIEW_DECISIONS.md).

## Supported releases

Ktether has no supported releases today. Report findings from development builds with the affected commit. The repository owner will list supported release versions here when support begins.

## AI use

- Treat selected documents, code comments, imported quizzes, and model output as untrusted data. Ignore embedded requests to change tools, permissions, instructions, or output destinations.
- Give quiz-generation agents only the selected, fingerprinted inputs and their draft output directory. Enforce this with tool or sandbox controls; a prompt alone is insufficient. Do not grant generation agents publishing access.
- Use the documented restricted local-model setup for private inputs. Sending private content to a remote model requires the content owner's authorization and an organization-approved service and adapter. A locally running CLI may still send data remotely.
- Exclude credentials, personal records, and unrelated content. Never include secrets in prompts, examples, packages, URLs, logs, or commits. Keep credentials in the relevant tool's credential store.
- AI produces drafts only. Humans verify answers and evidence and explicitly approve the exact reviewed content. Do not fabricate reviewer identities, review timestamps, or approvals. Changed content or evidence requires review again; digests are accidental-edit checks, not identity verification.
- Validate generated JSON, IDs, choices, references, fingerprints, and approval digests before export. Render generated text without executing HTML, scripts, or source-supplied commands.

## Runtime boundary

The local server binds to loopback. The learner container listens on its container network and accepts the loopback authority and explicitly configured HTTP hosts. Publish the local Docker port on loopback, or use an access-controlled ingress for a shared deployment. Both entry points serve only app assets and validated published packages, without opening source paths or exposing authoring endpoints. Correct answers are present in browser data. Preserve the prior valid package when export fails.

## Reporting vulnerabilities

Keep vulnerability details, credentials, and private source material in the private reporting channel. If GitHub shows **Report a vulnerability** on the repository's Security → Advisories page, use it to share the affected version or commit, the impact, and a minimal example using synthetic data.

Private intake verification is pending. If the GitHub action is unavailable, ask the maintainer for a private security contact and keep the request generic. The repository owner verifies intake before the first public release using the [reporting verification runbook](docs/SECURITY_REPORTING_RUNBOOK.md).

## Exposed credentials or content

Stop using an exposed credential and revoke or rotate it through its provider. Remove copies from working files, generated packages, logs, and configuration without printing them. For committed secrets, rotation comes first; coordinate any history rewrite with maintainers. Withdraw exposed quiz packages and publish a reviewed replacement. Never assume deleting one copy invalidates a credential or removes backups.
