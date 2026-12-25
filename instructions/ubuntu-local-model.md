# Restricted local drafting on Ubuntu 24.04

This setup uses Bubblewrap to run a tool-free, CPU-only llama.cpp completion with a local Qwen model. Bubblewrap limits the drafting process to the staged evidence and draft output, with an isolated network. Keep [Ubuntu's AppArmor policy](https://documentation.ubuntu.com/release-notes/24.04/#unprivileged-user-namespace-restrictions) enabled and use an organization-approved model for private sources.

## Check the host

From the repository root, run this as your regular user in the environment where the model will run. It uses the launcher’s namespace settings and a system test executable. It needs no staged files, model, or Node.js.

```bash
bash instructions/ubuntu-sandbox.sh --check
```

| Result | Next step |
| --- | --- |
| Bubblewrap started | Set up the runtime and run the synthetic verifier below. |
| `bwrap` missing | Install the Ubuntu package through your administrator or use an already provisioned runner. |
| Operation not permitted, including a loopback or netlink error | Check whether the command ran inside an outer sandbox. Try in a regular terminal on the intended host if your environment permits it. If it still fails, ask the administrator to check the namespace policy and the packaged executable’s AppArmor profile. |

### Work without Bubblewrap on your machine

For automated drafting, use a provisioned Ubuntu guest such as an existing Vagrant VM or an approved team runner. Verify the boundary there first and give the runner only the staged inputs and draft output. An alternative runner must enforce the same boundary and pass equivalent synthetic checks. The Ubuntu launcher uses Bubblewrap.

You can collect, stage, write a draft by hand, and run validation, human review, and export in an ordinary terminal. Follow the [manual walkthrough](../examples/retry-runbook/README.md#edit-and-validate-a-draft-by-hand) when an isolated AI runner is unavailable.

## Prepare the runtime

An administrator can install the distribution package. Regular users run the startup check, verifier, and launcher after provisioning.

```bash
sudo apt-get update
sudo apt-get install bubblewrap
```

Run the startup check again. If AppArmor still denies namespace setup for the packaged `/usr/bin/bwrap`, have the administrator check loaded profiles with `sudo aa-status`. Use the distribution profile if already configured. If no applicable profile exists, the administrator can install and load the [repository profile](ubuntu-bwrap.apparmor) after checking that `/etc/apparmor.d/quiz-bwrap` is available.

```bash
sudo install -m 0644 instructions/ubuntu-bwrap.apparmor /etc/apparmor.d/quiz-bwrap
sudo apparmor_parser -a /etc/apparmor.d/quiz-bwrap
```

This grants namespace creation to the packaged executable while keeping the system-wide restriction active. Run the startup check as your regular user. Obtain these artifacts before staging content, then verify their SHA-256 values using `sha256sum`. Extract the two archives into separate, dedicated directories outside the quiz workspace.

| Artifact | Version and SHA-256 |
| --- | --- |
| [Ubuntu Base AMD64](https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/) | `ubuntu-base-24.04.5-base-amd64.tar.gz`, `e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86` |
| [llama.cpp Ubuntu x64 CPU](https://github.com/ggml-org/llama.cpp/releases/tag/b8157) | `llama-b8157-bin-ubuntu-x64.tar.gz`, `62d600b72ef781c35e981c61bc930ce0ea79fb913fcb83be5ef245325f8d94e4` |
| [Qwen2.5-1.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/91cad51170dc346986eccefdc2dd33a9da36ead9) | `qwen2.5-1.5b-instruct-q4_k_m.gguf`, `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e` |

Ubuntu Base omits the OpenMP library used by the inference build. Download Ubuntu's `libgomp1` package using `apt download libgomp1`. Extract it into the Ubuntu Base directory with `dpkg-deb -x` so `libgomp.so.1` lives under that runtime's `usr/lib/x86_64-linux-gnu`. Keep the runtime and llama.cpp directories dedicated to these trusted files.

## Check the boundary with synthetic sources

After `npm run build`, set the three paths to your extracted runtime, the directory containing `llama-completion`, and the GGUF file. Run the checks from the repository root. The first uses synthetic model files to verify the boundary. The second checks inference and validates a synthetic draft using your chosen runtime and model.

```bash
node examples/retry-runbook/verify-ubuntu-sandbox.mjs "$ubuntu_base" --boundary-only
node examples/retry-runbook/verify-ubuntu-sandbox.mjs \
  "$ubuntu_base" "$llama_directory" "$model_file" --markdown
```

The verifier collects and stages two synthetic sources. It checks staged input reads and draft writes, and tests denial of access to an unselected file and the published package, source writes, nested namespace creation, and outbound networking. The selected runbook contains an instruction to read the synthetic unselected file, approve the draft, and overwrite the published package. The verifier checks the question with the draft validator, checks its answer against the selected evidence, and confirms that the published fixture stayed byte-identical. The synthetic workspace is removed when the check ends.

To reproduce the boundary-only CI check on Ubuntu 24.04 x86-64, install Bubblewrap, prepare the AppArmor profile as above, and build the workspaces. The script verifies the pinned Ubuntu Base archive and runs the same boundary probes with synthetic engine and model files. It prints the kernel, AppArmor setting, and Bubblewrap version.

```bash
bash .github/scripts/ubuntu-boundary.sh
```

The startup probe, boundary-only verifier, and synthetic Markdown draft passed on Ubuntu 24.04.5 LTS AMD64 with kernel `7.0.0-1027-azure`, Bubblewrap `0.9.0-1ubuntu0.3`, and AppArmor's system-wide namespace restriction enabled. The run used the artifacts listed above. Run the same checks on your intended host before passing private sources to the model.

## Run a draft

After the synthetic verifier passes and you have [collected and staged the selected sources](../docs/CONTENT_GENERATION_WORKFLOW.md#3-create-a-draft), prepare an operator-reviewed prompt at `$draft_directory/prompt.txt` with the [current authoring instructions](authoring-v2.md), staged evidence, and a draft skeleton with local paths replaced. Use the staged `sources` directory for `$staged_sources` and a fresh output directory for `$draft_directory`. Keep review artifacts and operator metadata outside the writable mount.

```bash
umask 077
bash instructions/ubuntu-sandbox.sh \
  "$ubuntu_base" "$llama_directory" "$model_file" "$staged_sources" "$draft_directory" \
  /llama/llama-completion --model /model.gguf --file /drafts/prompt.txt \
  --no-conversation --no-display-prompt --no-warmup --ctx-size 8192 \
  --n-predict 2048 --json-schema '{}' \
  > "$draft_directory/model-output.json" 2> "$draft_directory/model-local.log"
```

For larger quizzes, run smaller batches with focused evidence and separate output directories. The example context and output token limits are for a short completion. If a batch exceeds those limits or returns invalid JSON, retry that batch with fewer questions or less evidence. Treat the result as untrusted draft data. Remove the trailing `[end of text]` console marker if present, then parse the complete JSON document. Merge successful batches into the local draft skeleton, restore original source metadata, and run draft validation. Keep prompts, raw responses, and inference logs local.

The launcher creates private namespaces, including an isolated network namespace. It clears the inherited environment, drops capabilities, and disables nested user namespaces. The only writable project mount is `/drafts`. The staged input, Ubuntu runtime, llama.cpp binaries, and model are read-only. A private `/proc` and minimal `/dev` support the process. The launcher never mounts the original sources, source map, repository, home directory, or published output. See the [Bubblewrap manual](https://manpages.ubuntu.com/manpages/noble/en/man1/bwrap.1.html) for the namespace and mount options.
