# Changelog

## Unreleased — v0.1 draft

Ktether turns selected local Git and Markdown sources into reviewed engineering quizzes for same-machine practice.

### Included

- A local TypeScript CLI to collect and stage selected source files, validate version 1 drafts, preview and record explicit human review decisions, and export approved questions.
- A read-only loopback server with a browser catalogue, single-answer and multiple-answer questions, explicit submission, and explanations and recorded evidence after submission.
- A source-change report that identifies affected question IDs, including evidence cited through an engineering process.
- Hashed backups with configurable retention and restore to a new or empty workspace. Restored packages can be served while their original sources are offline.
- Three synthetic quizzes, a credential-free demo, and a contributor walkthrough. [Demo media](assets/demo/README.md), [contributor guide](CONTRIBUTING.md)

### Try the candidate

Install Git and Node.js 26.15.1 with npm 11.21.3, then run the following commands from a clean checkout.

```bash
npm ci
npm run demo
```

Open the printed `127.0.0.1` URL. The demo creates a fresh synthetic workspace so its evidence links refer to files available during the session. Press Ctrl+C to stop the demo and remove that workspace. [Installation and restore walkthrough](docs/DEPLOYMENT_RUNBOOK.md#install-from-a-clean-checkout)

### Known limits

- Scores are for self-check. The browser receives the correct answers, attempts stay in memory, and the local MVP has no accounts or shared deployment.
- Evidence is shown at the recorded version. Creators run the change check and obtain a new review before re-exporting changed material.
- Drafting can be manual or use an external tool that the team has approved for the selected inputs. The synthetic demo needs no model account. Native private-drafting verification remains pending.
- Ubuntu 24.04 and macOS are initial release targets with native acceptance still pending. Windows and WSL have no release support claim for this candidate.
- The three checked-in example packages contain references to temporary synthetic workspaces from their generation run. Their quiz flow works with `npm start`. Use `npm run demo` when you want to open the cited originals or exercise source-change checks.

[Release-candidate audit and open gates](docs/RELEASE_CANDIDATE_AUDIT.md)
