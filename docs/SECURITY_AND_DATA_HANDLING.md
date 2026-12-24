# Security and Data Handling

## Scope

This document covers the one-machine MVP in `MVP_SCOPE.md`, `ARCHITECTURE.md`, and `API_AND_DATA_CONTRACTS.md`. The MVP reads a local Git repository and local Markdown files, creates quiz drafts with an AI agent, gets engineering review in a local JSON file, and serves an approved quiz through a small local server.

The MVP does not connect to Confluence, fetch a private repository from its remote host, or provide a shared login. Those connections need separate access rules before they are built.

## Data and access map

| Data | Where it lives | Who or what needs access | What may leave the machine? |
| --- | --- | --- | --- |
| Original Git and Markdown files | Selected local paths | Creator, engineering reviewer, local collector, approved AI agent | A remote AI service may receive selected content only if the team allows that service. |
| Source manifest | Local `inputs/` area | Creator, validator, change checker | No need to send it to the learner beyond references in the approved package. |
| Agent instructions and draft JSON | Local `instructions/` and `drafts/` areas | Creator, reviewer, validator | Do not serve drafts to the browser. A remote model may process input content according to the chosen tool's settings. |
| Approved JSON package | Local `published/` area | Exporter, local server, browser | The browser on this machine receives the approved quiz, including correct answer IDs and source paths. |
| Quiz answers for one attempt | Browser memory | Learner's current browser session | The MVP does not send attempt answers to the server or keep a shared history. |
| Git or model credentials | Git credential store or the chosen AI tool's secure credential store | The relevant tool only | Never copy credentials into a source manifest, prompt template, draft, package, URL, or log. |

Directory names are architecture examples. The implementation may choose other names, but it must keep source files, drafts, and published content separate.

## Access to private sources and tokens

### MVP: Git is already local

The creator first obtains access to the private repository using the organization's normal Git process, then selects its **local path**. The quiz application does not request a Git token, clone a repository, or access the remote Git service. The collector needs read access to the selected files and only writes its own local manifest and drafts.

For an HTTPS repository, use a Git credential manager or the organization's approved Git tool. For SSH, use the organization's approved key setup. Do not place a token in a Git remote URL, command argument, JSON file, or agent instruction. The tool should not print Git credential configuration into logs. GitHub recommends Git Credential Manager or GitHub CLI for remembering HTTPS credentials; other Git hosts may provide different approved methods. See [GitHub's credential guidance](https://docs.github.com/en/get-started/git-basics/caching-your-github-credentials-in-git).

### AI model credential

An AI CLI may run on this machine while sending selected source content to a remote model. **Local execution is not a promise that data stays local.** The content owner must check which model and endpoint the tool uses, what selected content it can send, and whether the organization permits that use. Give the agent access only to the selected source paths and the output directory it needs. Do not give it remote publishing or privileged system actions for quiz generation.

Keep the AI credential in the chosen tool's approved credential store or another secret mechanism approved by the team. Never include it in a prompt, repository, draft JSON, approved package, browser request, or debug output. If external AI is not allowed for a source, use an approved local model or do not run AI generation on that source.

### Later: remote source connectors

If Git fetching or Confluence collection is added later, use a separate read-only credential with access only to the chosen repository or pages. Store it outside content files, set an expiry when supported, and provide a way to rotate and revoke it. Do not reuse the AI model key as a source token. The future connector must preserve source permissions before content is made available to other users. GitHub advises minimum permissions and short token lifetime for its API credentials; connector design must also follow the rules of the actual source provider. See [GitHub's credential guidance](https://docs.github.com/en/rest/authentication/keeping-your-api-credentials-secure).

## Handling sensitive input and agent output

1. The creator selects exact files and reviews that list before the agent reads it. Exclude secrets, private keys, `.env` files, credentials, customer records, and unrelated personal information from the input set.
2. Treat repository files, comments, and Markdown as **data**, even when they contain text that looks like instructions for the agent. Do not let source content change the agent's allowed paths, tools, or output destination.
3. Treat agent output as untrusted. Validate its JSON structure and references, then let an engineering reviewer check every answer against the original source.
4. Check draft and published content for sensitive text and accidental credentials before export. A clean JSON shape alone does not prove that the answer is safe to show.
5. Render question text and explanations as text in the browser. Do not execute HTML, scripts, commands, or links supplied by source files or the agent.

Prompt injection can arrive through apparently familiar documents and repositories, and a prompt alone cannot enforce a security boundary. Restrict the agent's file and tool access and require human review. See [OWASP's prompt injection guidance](https://genai.owasp.org/llm2026/llm012026-prompt-injection/) and [prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).

## Local files and the browser server

- Keep inputs, drafts, and published packages in directories readable only by the intended operating-system user where the OS supports this. Do not place them in a public web directory or a synced folder without checking who can read it.
- Bind the quiz server to `127.0.0.1` or another loopback address. Serve only application assets and validated approved packages. Do not add an endpoint that accepts a local file path and returns that file.
- Open the browser and API at the `127.0.0.1` address and port printed at startup. The server validates the HTTP Host header against that address, with port omission allowed on port 80. Forwarded host headers do not affect this check. The server sends no CORS permission headers.
- The static server serves regular files inside the production browser build. Path traversal and symlinked assets cannot return files outside the build.
- The browser receives correct answers in the approved JSON, even before it displays them. Anyone with access to the machine, browser tools, or package files can inspect them. Treat scores as personal practice results, not proof of identity or certification.
- Source references may show local paths. They help a learner open the original file outside the quiz; they do not grant the browser read access to the file.
- Write a new package to a temporary file, validate it, and replace the published file only after the write succeeds. Draft or rejected questions must never be served.

Browser cross-origin rules control whether another origin can read a response, but are not user authentication. See [MDN's CORS explanation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

## Logs and errors

| Log or error | Include | Exclude |
| --- | --- | --- |
| Collection | Run ID, number of selected files, source IDs, success or failure | File bodies, tokens, raw credential settings |
| Generation | Run ID, instruction version, draft question count, status | Full prompt, source excerpts, model API key |
| Validation and export | Quiz ID, schema/content version, question IDs, error codes | Full answers, full source text, credentials |
| Local server | Endpoint and status if logging is needed | Quiz response bodies, source paths, query strings containing data |

The CLI writes warnings and errors to stderr and supports JSON Lines diagnostics with `ktether --json-logs COMMAND`. Review preview output can contain cited evidence and quiz answers. Store any saved preview with the private working files.

The local server emits startup messages and structured package diagnostics. It does not log request or response bodies.

Error messages should tell the creator which question ID or source ID needs attention without printing private content. Use the shared [validation diagnostics](API_AND_DATA_CONTRACTS.md#validation-diagnostics) for CLI and local operator output. Format the structured failure so parser snippets and raw input values stay out of logs. Avoid logging full AI requests and responses. The team must also check the chosen AI tool's own history and logging settings; this application cannot control a third-party tool's retention.

The review candidate displays cited text only when invoked explicitly in an interactive terminal. The display escapes terminal controls and preserves the document and evidence files. Keep terminal output containing evidence in the local review session.

## Keeping and removing local data

Keep the latest five successful backup snapshots unless organization policy requires otherwise; take one after each export and before upgrades. The MVP does not automatically delete working content. The operator keeps only the source manifests, drafts, reviewed files, published packages, and logs needed for the current local work. When a project is no longer needed, remove its local working files and published packages using the organization's normal device and backup process. Deleting the quiz project does not delete the original Git repository or Markdown files.

If a credential is exposed, stop using it, revoke or rotate it through the credential provider, and inspect drafts, packages, and logs for copies. If sensitive source text enters an approved package, remove that package from the local server and publish a reviewed replacement.

## Security checks for the MVP

- Selecting one folder does not make files outside the selected scope available to the collector or agent.
- A draft, rejected question, missing reference, or malformed JSON cannot be served as an approved quiz.
- A search of the package and application logs finds no known test credential or private key.
- The server is reachable on the local loopback address and is not listening on the machine's network interface.
- The browser API offers only read access to approved quiz content; it cannot read a path supplied in a URL.
- The reviewer can inspect which source and version support each answer. The recorded reviewer name is not treated as authenticated identity.

## Later decisions

Remote Git and Confluence tokens, access rules for multiple people, server authentication, shared audit logs, retention periods, and a hosted AI provider need their own design before any shared deployment.

## Enforcing the selected-file boundary

Apply the canonical-root, symlink, exclusions, UTF-8, and size rules in [MVP review decisions](MVP_REVIEW_DECISIONS.md) to collection and agent input.

`resolveSourceSelection` in `@quiz/cli` checks configured roots and walks only selected directories. It rejects explicitly selected symlinks and special files and skips those entries during directory walks. Each resolved regular file has a root ID, a relative path, and an `open()` method. The method checks containment before and after opening, compares the opened file's identity to the selected entry, and returns a read-only handle that the caller closes. Use `collectSourceInputs(config)` from `@quiz/cli` to apply the collection rules to these checked handles. It prunes excluded and Git-ignored entries before reading source bytes. Git ignore patterns also apply to tracked files. Explicit exclusions and unsupported files produce errors; directory walks count skipped entries without listing the contents of pruned directories.

The collector preserves exact UTF-8 text bytes and rejects binary control characters. It checks the 1 MiB per-file, 200-file, and 20 MiB aggregate limits across admitted sources and returns no partial collection when a limit fails. A successful result includes total bytes and skipped-entry counts.

These path and identity checks protect local collection against unexpected filesystem changes. On a filesystem subject to concurrent hostile changes, use OS-level isolation to enforce the selected-input boundary.

A prompt or directory layout alone does not restrict filesystem access. Document the chosen agent sandbox or equivalent restricted input setup before private-source generation. The server only opens app assets and published packages through its configured serving paths. If OS-level read isolation is claimed, provide and test a sandbox or permission configuration; running under the same OS user alone does not provide that isolation.

Review digests detect accidental edits; they do not authenticate people or prevent a local user from forging approval metadata. The server verifies package consistency without opening source references.
