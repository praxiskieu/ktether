# Security policy

The project is currently in design and has no supported application release. The controls below are implementation requirements, not a claim that safeguards already exist. Detailed requirements are in [Security and data handling](docs/SECURITY_AND_DATA_HANDLING.md) and [MVP review decisions](docs/MVP_REVIEW_DECISIONS.md).

## AI use

- Treat selected documents, code comments, imported quizzes, and model output as untrusted data. Ignore embedded requests to change tools, permissions, instructions, or output destinations.
- Give quiz-generation agents only the selected, fingerprinted inputs and their draft output directory. Enforce this with tool or sandbox controls; a prompt alone is insufficient. Do not grant generation agents publishing access.
- Use the documented restricted local-model setup for private inputs. Sending private content to a remote model requires the content owner's authorization and an organization-approved service and adapter. A locally running CLI may still send data remotely.
- Exclude credentials, personal records, and unrelated content. Never include secrets in prompts, examples, packages, URLs, logs, or commits. Keep credentials in the relevant tool's credential store.
- AI produces drafts only. Humans verify answers and evidence and explicitly approve the exact reviewed content. Do not fabricate reviewer identities, review timestamps, or approvals. Changed content or evidence requires review again; digests are accidental-edit checks, not identity verification.
- Validate generated JSON, IDs, choices, references, fingerprints, and approval digests before export. Render generated text without executing HTML, scripts, or source-supplied commands.

## Runtime boundary

The MVP binds to loopback, serves only app assets and validated published packages, and exposes no arbitrary-file or authoring endpoint. Serving validation must not open source paths. Correct answers are present in browser data; quizzes are practice tools, not secure exams. Preserve the prior valid package when export fails.

## Reporting vulnerabilities

Do not put credentials, private source text, or exploit details in public issues, pull requests, or AI conversations. If the repository offers GitHub's private **Report a vulnerability** action under its Security tab, use it. Include the affected revision, impact, and minimal reproduction using synthetic data.

A private reporting channel has not yet been verified. Before the first public release, the repository owner must enable and test private reporting or publish a monitored private contact here. If neither is available, open only a generic request for a private security contact, without sensitive details. This project does not promise a response time yet.

## Exposed credentials or content

Stop using an exposed credential and revoke or rotate it through its provider. Remove copies from working files, generated packages, logs, and configuration without printing them. For committed secrets, rotation comes first; coordinate any history rewrite with maintainers. Withdraw exposed quiz packages and publish a reviewed replacement. Never assume deleting one copy invalidates a credential or removes backups.
