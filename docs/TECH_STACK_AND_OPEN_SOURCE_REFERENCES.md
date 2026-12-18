# Technical Stack and Open-Source References

**Project:** Internal Knowledge & Workflow Platform — local engineering quiz MVP  
**Status:** Proposed technical choices; product scope is agreed, implementation choices are recommendations.  
**Reviewed:** 18 December 2026

## Goal and boundary

Build a small, open-source, local tool that helps an engineering team turn selected Git and Markdown sources into reviewed onboarding quizzes. One person runs it on one machine. A creator uses an AI agent to draft questions, an engineer approves each question in JSON, and a learner takes the approved quiz in a local browser.

The quiz app does not run an AI model. An AI CLI runs during content creation and may use a remote model only if the team permits sending the selected private content to that model. The first release does not need accounts, a database, Confluence, hosted AI, or a shared deployment.

See `PRODUCT_VISION.md`, `MVP_SCOPE.md`, `CONTENT_MODEL.md`, `CONTENT_GENERATION_WORKFLOW.md`, `ARCHITECTURE.md`, and `API_AND_DATA_CONTRACTS.md` for the agreed behavior and JSON contract. This document recommends tools to implement that behavior; it does not change those contracts.

## Recommended language and tools

| Part | Choice | Reason and MVP use |
| --- | --- | --- |
| Main language | **TypeScript** | One language for the local CLI, validation, server, and browser. Keep shared content types and schema in one package. |
| Runtime and package manager | **Node.js 26 LTS + npm workspaces** | Supported runtime and simple monorepo setup. Check dependency support before locking the version. |
| Source collection | **Node.js file APIs + installed Git CLI** | Read only selected paths. Use `git` to record the repository commit and Node's crypto API to fingerprint file content, including uncommitted files. The user obtains any private repo through their existing Git setup first. |
| Content format | **UTF-8 JSON + JSON Schema** | Match the agreed draft, review, and published package contracts; enable deterministic checks and readable local files. |
| Schema validator | **Ajv** | Validate the JSON structure in the CLI before export and when the server loads packages. Add custom checks for IDs, references, approvals, and source changes. Schema validation alone cannot prove an answer is true. |
| Local API | **Fastify** | Small server for app assets and the two read-only quiz endpoints. Bind to `127.0.0.1`; read only validated packages in `published/`. |
| Browser UI | **React + Vite + TypeScript** | Build a focused quiz interface with single-answer and multiple-answer choices, result, explanation, and source references. Keep the UI separate from content generation. |
| Styling | **Plain CSS first** | Few screens are needed. Add a component library only if real UI needs justify it. |
| AI authoring | **Versioned agent instructions and JSON examples; user-selected AI CLI** | Keep generation independent of one model provider. The agent writes a draft file; it never marks questions approved. No AI SDK is needed inside the application for MVP. |
| Package scripts | **npm scripts** | Provide clear local commands such as `collect`, `validate`, `export`, `check-sources`, `build`, and `start`. Exact command names can be set during implementation. |
| Verification | **Vitest for validation and scoring; one Playwright browser flow** | Test the content gate and the learner's basic path. A real example package should exercise source references and approval before release. |
| Storage | **Local files only** | Keep source manifests in `inputs/`, drafts and review JSON in `drafts/`, approved packages in `published/`. No database is needed for a single-machine practice quiz. |

This is a recommendation, not an approved implementation decision. If the team already uses Python heavily, a Python CLI with a small local web server is also viable; avoid two server stacks for this small MVP.

### Data path

```text
Selected local Git + Markdown
  → source manifest (commit / fingerprint)
  → user-selected AI CLI with project instructions
  → draft JSON
  → validation and engineering review in JSON
  → validated published JSON
  → local read-only server
  → browser quiz
```

The learner browser receives correct answer IDs in the approved JSON and scores locally. This is a self-check, not a secure exam. The server exposes only `GET /api/v1/quizzes` and `GET /api/v1/quizzes/{quizId}` for quiz data; the existing API document defines their responses. No endpoint accepts arbitrary file paths.

## Open-source projects to inspect before implementation

| Project | What it already covers | What to check for this MVP |
| --- | --- | --- |
| [MarkQ](https://github.com/huanngdev/markq) ([MIT](https://github.com/huanngdev/markq)) | File-based quizzes; single and multiple answers; validation CLI and a Codex authoring skill; local web UI. | Closest candidate to assess for reuse or contribution. Check its quiz file format, dependency footprint, review and publication flow, and whether source-version tracking can fit without changing its core approach. Its documented stack includes Next.js, Bun, and SQLite, while our proposed MVP uses approved JSON and no database. |
| [AI Quiz Generator](https://github.com/quantamsage/ai-quiz-generator) ([MIT](https://github.com/quantamsage/ai-quiz-generator)) | Generates a browser quiz from uploaded notes, including Markdown, with a Gemini API key. | Study prompt/output validation and quiz UX; check how to avoid tying generation to one provider. It is a reference for document-to-quiz work, not evidence of a Git-to-approved-content workflow. |
| [Backstage](https://github.com/backstage/backstage) ([Apache-2.0](https://github.com/backstage/backstage/blob/master/LICENSE)) | Software catalog and TechDocs for developer portals. | Learn how developer teams organize service and documentation context. Its portal scope is larger than this one-machine MVP. |
| [Onyx Community Edition](https://github.com/onyx-dot-app/onyx-foss) ([MIT](https://github.com/onyx-dot-app/onyx-foss/blob/main/LICENSE)) | AI search and answers over connected internal knowledge. | Future reference for connectors and search if needed. Avoid copying its ingestion, indexing, and service footprint into the MVP. |
| [Moodle](https://github.com/moodle/moodle) ([GPL-3.0](https://github.com/moodle/moodle)) | Mature quiz and question-bank workflows. | Reference for question review ideas and learning UX; deployment and course management are outside the MVP. Check license obligations before reusing any code. |

These projects overlap in parts. This scan does not establish that any one project already supports the full agreed workflow: selected Git/Markdown sources → cited draft → per-question engineering approval → affected-question report after a source change → local approved quiz. Verify their code and current licenses before deciding to fork or reuse code.

## Build, extend, or contribute?

1. **First, run MarkQ with a small sample quiz** and inspect its format and CLI. Compare it to `CONTENT_MODEL.md` and `API_AND_DATA_CONTRACTS.md` using the same sample.
2. **If its content model can support source references, review state, and source-version checks cleanly,** consider contributing a feature or making an extension. Confirm the maintainers' contribution path and the total maintenance cost.
3. **If those additions would require a different content model or runtime,** build the small local tool described above. Reuse ideas, not source code without checking license terms.
4. **Release with a safe sample repository and quiz** so people can try the complete flow without private company files or an AI subscription. Document the optional AI CLI step separately.

## Open-source release plan

- Publish a working local example, installation guide, JSON Schema, agent instructions, and the small validator/exporter before adding more connectors.
- Use a license that matches the maintainers' goals. **Apache-2.0** is a reasonable proposed default because it permits broad reuse and includes an express patent grant. **MIT** is a shorter permissive option. Decide with contributors before the first public release and check licenses of any copied code or assets.
- Keep sample inputs synthetic. Never commit private repositories, prompts containing private source text, draft quizzes from company systems, credentials, or real local source paths.
- Define contribution rules, a security-reporting contact, and which changes require a new JSON `schemaVersion`.
- Judge interest by actual runs and contributions from engineering teams, particularly whether people can review generated questions and find ones affected by source changes. Stars alone do not prove that the workflow is useful.

Open source makes the tool available for local adoption and feedback. It does not require a commercial edition or a hosted service to be useful.

## Deferred choices

| Decision | When it is needed |
| --- | --- |
| Confluence and remote Git connectors, credentials, access control | When adding remote collection. |
| GUI generation, user-supplied API keys, built-in AI providers | When adding generation inside the app. |
| Shared deployment, accounts, trusted reviewer identity, results storage | When several people use one installation. |
| Sales or other role-specific content and approval rules | When extending beyond the first engineering audience. |
| Official OS support and backup destination | Before publishing a platform-specific installation runbook. Test at least the chosen first OS; do not claim support for untested systems. |

## Primary references

- [Node.js release status and support](https://nodejs.org/en/about/previous-releases) — check the LTS status when implementing.
- [Node.js Release Working Group schedule](https://github.com/nodejs/Release).
- [Fastify documentation](https://fastify.dev/docs/latest/).
- [Ajv documentation](https://ajv.js.org/).
- [React documentation](https://react.dev/) and [Vite documentation](https://vite.dev/).
- [Vitest documentation](https://vitest.dev/) and [Playwright documentation](https://playwright.dev/).
- [Open Source Initiative: Apache-2.0 license](https://opensource.org/license/apache-2-0) and [OSI FAQ on commercial use](https://opensource.org/faq).
- Project README and license links in the comparison table above.
