# Deployment Runbook

## Purpose

This runbook describes how to set up, start, update, back up, and restore the quiz MVP on one machine. It follows `MVP_SCOPE.md`, `ARCHITECTURE.md`, `API_AND_DATA_CONTRACTS.md`, and `SECURITY_AND_DATA_HANDLING.md`.

Use a clean checkout of the application and keep its revision with your backup records. The initial release targets are Ubuntu 24.04 and macOS 14 or later. See [verification status](#verification-status) for the environments actually exercised.

## What runs on the machine

| Item | Purpose | Stored where |
| --- | --- | --- |
| Local Git repository and Markdown files | Original learning sources | Selected local paths outside or inside the project |
| Project application | Collector, validator, exporter, local server, browser assets | Installed project directory |
| Agent instructions and AI CLI | Create draft quiz JSON before use | Project instructions and the team's chosen AI tool |
| Local working content | Source manifest, draft JSON, reviewed JSON | Project `inputs/` and `drafts/` areas |
| Approved package | Only data served to the learner | Project `published/` area |

The source repository is already available locally through the team's normal Git process. The MVP does not fetch Git or Confluence with an application token. An AI CLI may use a remote model; check the team's permission to send selected sources to that model before running it.

## Install from a clean checkout

Install Git and [Node.js 26.15.1](https://nodejs.org/en/download/archive/v26.15.1) for your machine's architecture. This Node.js release includes npm 11.21.3. Install Python 3 for the `ktether` CLI and its tests. Use a browser on the same machine as the application. The first dependency install needs access to the npm registry. The synthetic walkthrough uses no model or provider credentials.

Open a terminal at the root of a clean checkout of the trusted source. Record the revision and confirm the runtime versions before installing.

```bash
git rev-parse --short HEAD
git --version
python3 --version
node --version
npm --version
npm ci
npm run build
export PATH="$PWD/bin:$PATH"
ktether --help
```

Expect `v26.15.1` and `11.21.3`. Run `npm run check` for lint, build, type checking, and the service and CLI test suite. For automated browser acceptance, run `npx playwright install --with-deps chromium` on Ubuntu or `npx playwright install chromium` on macOS, then run `npm run test:e2e`. Ubuntu's browser system dependency install can request administrator access. [Playwright installation for CI](https://playwright.dev/docs/ci)

## Try the offline demo

Run `npm run demo` and open the printed URL on `127.0.0.1`. Pick **Retry procedure**, **Deployment rollback**, or **Incident handoff**. Submit both Practice questions, then select **View summary**. Open a question from the summary to revisit its answer and expand **Source evidence**. Press Ctrl+C to stop the server and remove the demo's temporary workspace. If port 4317 is busy, run `npm run demo -- --port 4318`.

## Run the learner app in Docker

From the repository root, build the image. Docker copies the explicitly included files from `published/` into the image and validates them during the build. Mount a directory of your own approved exports to replace the bundled catalogue at runtime. Set `published_dir` to your configured export directory if it differs from `./published`.

```bash
docker build -t ktether:local .
published_dir="$PWD/published"
docker run --rm --name ktether -p 127.0.0.1:4317:4317 \
  --mount "type=bind,source=$published_dir,target=/data/published,readonly" \
  ktether:local
```

Open the [learner catalogue](http://127.0.0.1:4317/) and confirm your approved exports appear. The mount source must already exist. Omit the mount to use the bundled quizzes. The image runs the learner with Node as UID and GID `1000:1000`. npm and npx are build tools. If your mounted exports are owned by a different regular user, set a readable runtime UID and GID with Docker's `--user` option. Ktether writes exports with owner-only permissions, so use a suitable runtime identity or grant access to that identity. [Docker bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)

| Runtime setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4317` | HTTP port inside the container. |
| `KTETHER_PUBLISHED_DIR` | `/data/published` | Directory containing regular, validated published JSON files. |
| `KTETHER_ALLOWED_HOSTS` | Empty | Additional accepted HTTP Host values, separated by commas. Include a port when the client sends one. The loopback authority on the container port is accepted for local requests and the image health check. |

### Use the image on a hosting platform

- **Vercel**. Use the repository root and select the **Container** preset. Set `PORT=4317` for routing. Enable access to system environment variables so the container accepts the exact deployment, branch, and production domains Vercel provides. Use `KTETHER_ALLOWED_HOSTS` for additional domains or when those variables are unavailable. The image includes the reviewed exports explicitly named in [.dockerignore](../.dockerignore). Update the listed files with versions approved for the hosted audience, then deploy from the commit containing those files. Verify the Home page and `/api/v1/quizzes` on the new deployment URL. [Vercel Container Runtime](https://vercel.com/docs/functions/runtimes/container) · [System environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)
- **Kubernetes and Helm**. Use the image in a Deployment with a Service targeting port `4317`. Mount a read-only directory of regular published JSON files and configure the accepted ingress host. When provisioning from projected ConfigMaps or Secrets, copy the files into a regular directory before the server starts, since the package loader rejects symbolic links. A TCP probe on the container port checks whether it is listening. [Kubernetes probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/)

For a shared deployment, grant access at the ingress or platform and mount only the packages approved for that audience. The browser receives question content, answers, and evidence metadata.

### Verify the image in CI

The [Learner image job](../.github/workflows/native-ci.yml) runs Docker build checks and builds a disposable image from the checked-out revision with a synthetic demo export. Its smoke test uses in-container loopback to check health, UID and GID, the browser asset, and the catalogue and quiz endpoints. Grype fails the job for image vulnerabilities rated high or critical with a fix available. The dependency audit gates on high and critical npm advisories. [Docker build checks](https://docs.docker.com/build/checks/) · [Anchore scan inputs](https://github.com/anchore/scan-action#action-inputs) · [npm audit threshold](https://docs.npmjs.com/cli/npm-audit/#audit-level)

## Exercise installation through restore

Run the following blocks from the repository root in the same terminal. They use disposable synthetic Git and Markdown sources. Start with a fresh fixture when repeating the walkthrough.

### Collect and validate a draft

```bash
fixture_dir=$(node --input-type=module -e '
  import { createRetryRunbookFixtures } from "./examples/retry-runbook/create-fixtures.mjs";
  console.log(await createRetryRunbookFixtures({ includeContractFixtures: false }));
')
config="$fixture_dir/quiz.config.json"
working="$fixture_dir/drafts/installation.draft.json"
ktether collect --config "$config"
ktether stage --config "$config"
```

Collection should report two files and no skipped entries. Stage should report two files and a run ID. The collector assigns its own source IDs, so generate a fresh synthetic draft from the new manifest. This block writes the draft that the remaining steps use.

```bash
node --input-type=module - "$fixture_dir" "$working" <<'NODE'
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildContent } from "./examples/retry-runbook/content.mjs";

const [, , fixture, output] = process.argv;
const manifest = JSON.parse(await readFile(join(fixture, "inputs", "source-manifest.json"), "utf8"));
const policy = manifest.sourceFiles.find(({ rootId }) => rootId === "policy-repo");
const runbook = manifest.sourceFiles.find(({ rootId }) => rootId === "runbook-folder");
const { draft } = buildContent({ ...manifest, sourceFiles: [policy, runbook] });
await writeFile(output, JSON.stringify(draft, null, 2) + "\n", { flag: "wx" });
NODE
ktether validate --stage draft --input "$working" --config "$config"
```

Expect validation to pass with `evidence_unresolved` warnings for `q-3` and `q-4`. Leave those questions in draft.

### Review and export

Open the two originals under `$fixture_dir/sources`. In an interactive terminal, set `reviewer` to your name and preview the proposed approval. Compare the cited lines, choices, and explanation with the original synthetic evidence.

```bash
reviewer="Your Name"
ktether review --input "$working" --question q-1 \
  --decision approved --reviewer "$reviewer" --config "$config"
```

After checking the evidence yourself, run the following commands and type `approve` at each prompt. Press Enter without typing the token to cancel. Both approved questions are needed to practise both question types. The first saved decision converts the working file to reviewed content while keeping its filename.

```bash
ktether review --input "$working" --question q-1 \
  --decision approved --reviewer "$reviewer" --config "$config" --apply
ktether review --input "$working" --question q-2 \
  --decision approved --reviewer "$reviewer" --config "$config" --apply
ktether validate --stage reviewed --input "$working" --config "$config"
ktether export --input "$working" --config "$config"
published="$fixture_dir/published/retry-quiz.json"
ktether check-sources --input "$published" --config "$config"
```

Expect two approved questions in the export and a report that all cited source bytes match. If validation, export, or the change check fails, resolve the reported issue before continuing.

### Start and stop the local server

```bash
npm start -- --published "$fixture_dir/published"
```

Open the URL printed by the server. The default is `http://127.0.0.1:4317`. Select **Retry procedure**, complete the two questions, submit, then expand an explanation and its source reference. To inspect the browser's inputs, open `/api/v1/quizzes` for the catalogue or `/api/v1/quizzes/retry-quiz` for quiz detail at the same address. Press Ctrl+C before moving to the backup step. If the port is busy, add `--port 4318` and use the printed URL.

### Back up and restore the synthetic workspace

The following backup destination is a temporary directory for this exercise. For real work, use the [approved backup destination](#backup). Copy the snapshot ID printed by backup into `snapshot_id` before running restore.

```bash
recovery_test_dir=$(mktemp -d "${TMPDIR:-/tmp}/quiz-install.XXXXXX")
mkdir "$recovery_test_dir/backups"
ktether backup --config "$config" --destination "$recovery_test_dir/backups"
```

```bash
snapshot_id="PASTE_SNAPSHOT_ID"
restored="$recovery_test_dir/restored"
ktether restore --snapshot "$recovery_test_dir/backups/$snapshot_id" --destination "$restored"
cmp "$published" "$restored/published/retry-quiz.json"
test -f "$restored/recovery/root-2/retry-runbook.md"
npm start -- --published "$restored/published"
```

Repeat the browser check using the restored package and stop the server with Ctrl+C. After checking the restore, remove the disposable fixture and recovery test directories printed by `printf '%s\n' "$fixture_dir" "$recovery_test_dir"`.

## Use your own sources

Use the [synthetic configuration](../examples/retry-runbook/README.md) as a field reference and follow the [configuration contract](MVP_DELIVERY_PLAN.md#project-configuration). Configure absolute local source roots, explicit root-relative selections, and separate workspace directories. Use the [content generation workflow](CONTENT_GENERATION_WORKFLOW.md) to write a draft manually or with an approved tool. Check the [Ubuntu](../instructions/ubuntu-local-model.md) and [macOS](../instructions/macos-local-model.md) drafting verification status before using private inputs. The learner server needs only the published directory.

## Loading an updated content package

1. Run the local source change check against the published package. Record which approved question IDs cite changed files.
2. Follow the [existing-quiz workflow](CONTENT_GENERATION_WORKFLOW.md#update-an-existing-quiz) to refresh affected questions or add coverage for a feature. Get engineering approval for new or changed questions, confirm which question IDs will ship, and set a new quiz `contentVersion` for the updated package.
3. Run final validation and export again. After a successful export, [back up the workspace](#backup).
4. Request the catalogue and quiz detail again. Confirm that the API returns the new `contentVersion` and expected question IDs without restarting the server. An open attempt uses the package loaded when that attempt started.

If the new package is invalid, do not replace the previous valid package. If the original source file is missing, restore the file or correct its reference and get engineering review before exporting a new package.

## Upgrading the application

Run the [backup command](#backup) with the currently installed version before changing the application or its dependencies. Confirm that the command reports a finalized snapshot ID and record it with the current application version. After upgrading, run the local operations checks in the [test plan](TEST_PLAN.md).

## Backup

**Backup destination:** a required operator-supplied approved directory on a separate device or managed backup volume, outside the project and original source roots. The destination is an environment value, not an unresolved architecture choice. Keep the backup separate from the working project directory so a local project folder failure does not also remove the backup. Check the organization's rules before placing internal quiz content on any shared or external drive.

Let collection, review, and export finish before creating a backup. Build the workspace and run the command with an existing approved backup directory.

```bash
npm run build
ktether backup --config ./quiz.config.json --destination /approved-backup/quiz
```

The command reports the finalized snapshot ID. `snapshot-manifest.json` records its UTC creation time, project ID, file hashes, and recorded Git commits. `workspace/` preserves project-relative paths. Selected standalone Markdown goes under `recovery/root-N/` for operator placement.

| Back up | Why |
| --- | --- |
| Source selection configuration and source manifest | Keeps source IDs, paths, and recorded versions |
| Versioned agent instructions | Saves `instructions/authoring-vN.md` for existing drafts |
| Draft and reviewed JSON | Keeps named working files and other quiz-shaped JSON under the configured drafts directory |
| Approved JSON packages | Saves validated exports under the configured published directory |
| Local Markdown files maintained only on this machine | They cannot be recovered from a Git remote |

The application source can be reinstalled from its trusted release or repository if that copy is available. A Git repository can be obtained again through the normal Git process if its remote is still available; retain the commit recorded in the quiz references. Do not include AI keys, Git tokens, SSH private keys, credential stores, full agent prompts containing private data, or raw logs in the backup by default. Follow the organization's backup and device rules for private content.

After each successful backup, the command keeps the five newest verified snapshots for this project at the selected destination. It leaves other projects and incomplete or invalid snapshots in place. To apply an organization-required count, supply it on every run.

```bash
ktether backup --config ./quiz.config.json --destination /approved-backup/quiz --retain 10
```

If backup fails before finalization, earlier snapshots are preserved. If the command prints a snapshot ID and a retention warning, the backup succeeded and retention needs attention. Check destination access and the system clock before retrying. If the command reports a backup lock after an interrupted run, confirm that no backup for the project is running before clearing its stale lock. See the [backup and restore contract](MVP_DELIVERY_PLAN.md#backup-and-restore-contract).

## Restore

1. Stop the local server. Keep the damaged working directory separate until the restore is checked; do not overwrite the only usable copy blindly.
2. Reinstall the recorded compatible application version and its required runtime. Run the restore command with an approved, finalized snapshot and a new or empty workspace. Its parent directory must already exist.

   ```bash
   npm ci
   npm run build
   ktether restore --snapshot /approved-backup/quiz/snapshot-id --destination ./restored-quiz
   npm start -- --published ./restored-quiz/published
   ```

3. Use the restored configuration to identify the published directory if it differs from `published/`. Check the quiz list and complete an attempt in the browser. Confirm the expected content version and source reference display. The server validates published packages without opening original sources.
4. For authoring recovery, compare the saved standalone Markdown under `restored-quiz/recovery/root-N/` with the original locations and place the files explicitly. Use the team's normal Git access to obtain the commits recorded in the snapshot manifest. If source paths change, update the configuration and references, then get a new review. Run `ktether check-sources` and the source-aware validation before exporting a new revision.

## Recover an interrupted review or export

The commands `review --apply` and `export` use per-file locks. If a process is forcibly stopped, its lock can remain. If you see `review_write_conflict` or `export_write_conflict`, first confirm that no review or export is still running for that file or quiz. Keep other operators from starting the same write during recovery.

- **Review.** In the directory containing the working JSON, look for `.review-<sha256>.lock`. Compute the exact filename by passing the working file's basename to `node -e 'console.log(".review-" + require("node:crypto").createHash("sha256").update(process.argv[1]).digest("hex") + ".lock")' -- quiz.reviewed.json`. Substitute the actual basename.
- **Export.** In the configured published directory, look for `.<quiz-id>.json.export-lock`.

Remove only the matching lock after confirming that the writer has stopped. For review, open a fresh preview and confirm the decision again. For export, rerun the command. Keep the working JSON and the last published package in place. Hidden temporary directories are ignored by the learner server.

## Common problems

| Symptom | Check | Action |
| --- | --- | --- |
| Browser cannot reach the app | Server running, configured port, loopback binding | Run `npm start -- --config <file>` or pass `--published <directory>` and `--port <port>`. Use the printed loopback URL. |
| No quiz in the list | The configured published directory contains a valid approved package | Validate and export, then mount the export or include its path in the Docker build and redeploy. |
| Package is rejected | JSON parsing, schema version, IDs, answers, review fields, references | Fix the reported IDs and export again. Keep the earlier valid package. |
| Source reference is broken | Local path, SHA-256 file fingerprint, heading or line location | Restore the source or have engineering review and update the reference. |
| Changed source is reported | Source version recorded in the quiz and current file | Review affected questions. A change report alone does not say that an answer is wrong. |
| Unexpected quiz version | API quiz summary and package `contentVersion` | Reload the browser; check that export finished and the server is loading `published/`. |

## Verification status

| Environment | Installation walkthrough |
| --- | --- |
| Debian 12 x86-64 | Clean checkout `ab43c8b` with Git 2.39.5, Node.js 26.15.1, npm 11.21.3, and Chromium 161.0.8219.4. Install, collect, stage, validation, review preview and cancellation, export with synthetic fixture approvals, source-change reporting, backup, and restore passed. Chromium completed both the original quiz and the restored quiz with the original sources offline for the restore check. |
| Ubuntu 24.04 x86-64 | Native CI and operator walkthrough pending. |
| macOS 15 arm64 | Manual release-target verification and operator walkthrough pending. macOS 14 also has no recorded installation walkthrough. |

Record the application revision, OS version and architecture, Git, Node.js, npm, and browser versions. Ask a second operator to follow the guide through restore on each release target and record any steps that needed help. The [Native CI workflow](../.github/workflows/native-ci.yml) provides automated Ubuntu checks. On macOS, run `npm ci`, `npm run check`, and `npm run test:e2e` when verifying the release target. Follow the platform drafting runbooks for private AI drafting verification.
