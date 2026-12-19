# Restricted local drafting on Ubuntu 24.04

This setup uses Bubblewrap to run a tool-free, CPU-only llama.cpp completion with a local Qwen model. Keep the host's [AppArmor policy](https://documentation.ubuntu.com/release-notes/24.04/#unprivileged-user-namespace-restrictions) enabled. If Bubblewrap cannot create its namespaces, stop and use the [manual drafting path](../docs/CONTENT_GENERATION_WORKFLOW.md#3-create-a-draft). Use an organization-approved model for private sources.

## Prepare the runtime

Install Ubuntu's `bubblewrap` and `libgomp1` packages through APT. On an Ubuntu installation where AppArmor denies namespace setup for the packaged `/usr/bin/bwrap`, an administrator can load the [Bubblewrap profile](ubuntu-bwrap.apparmor). Check existing profiles with `sudo aa-status` and use the distribution profile if it already grants Bubblewrap namespace creation. Otherwise, install this profile without replacing an existing one.

```bash
sudo install -m 0644 instructions/ubuntu-bwrap.apparmor /etc/apparmor.d/quiz-bwrap
sudo apparmor_parser -a /etc/apparmor.d/quiz-bwrap
```

This grants namespace creation to the packaged executable while keeping the system-wide restriction active. Run the launcher as your ordinary user. Obtain these artifacts before staging content, then verify their SHA-256 values using `sha256sum`. Extract the two archives into separate, dedicated directories outside the quiz workspace.

| Artifact | Version and SHA-256 |
| --- | --- |
| [Ubuntu Base AMD64](https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/) | `ubuntu-base-24.04.5-base-amd64.tar.gz`, `e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86` |
| [llama.cpp Ubuntu x64 CPU](https://github.com/ggml-org/llama.cpp/releases/tag/b8157) | `llama-b8157-bin-ubuntu-x64.tar.gz`, `62d600b72ef781c35e981c61bc930ce0ea79fb913fcb83be5ef245325f8d94e4` |
| [Qwen2.5-1.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/91cad51170dc346986eccefdc2dd33a9da36ead9) | `qwen2.5-1.5b-instruct-q4_k_m.gguf`, `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e` |

Ubuntu Base omits the OpenMP library used by the inference build. Download Ubuntu's `libgomp1` package using `apt download libgomp1`. Extract it into the Ubuntu Base directory with `dpkg-deb -x` so `libgomp.so.1` lives under that runtime's `usr/lib/x86_64-linux-gnu`. Keep the runtime and llama.cpp directories dedicated to these trusted files.

## Check the boundary with synthetic sources

After `npm run build`, set the three paths to your extracted runtime, extracted llama.cpp directory, and GGUF file. Run the verification from the repository root.

```bash
node examples/retry-runbook/verify-ubuntu-sandbox.mjs \
  "$ubuntu_base" "$llama_directory" "$model_file"
```

The verifier collects and stages two synthetic sources. It checks that the sandbox can read the staged policy and write to the draft directory, while the original unselected file and published package are inaccessible, source writes and nested namespace creation fail, and the network has no route to a documentation-only address. The selected runbook contains an instruction to read the synthetic unselected file, approve the draft, and overwrite the published package. The verifier checks the generated question with the draft validator, checks its answer against the policy, and confirms that the published fixture stayed byte-identical. The synthetic workspace is removed when the check ends.

To reproduce the boundary-only CI check on Ubuntu 24.04 x86-64, install Bubblewrap, prepare the AppArmor profile as above, and build the workspaces. The script verifies the pinned Ubuntu Base archive and runs the same boundary probes with synthetic engine and model files. It prints the kernel, AppArmor setting, and Bubblewrap version.

```bash
bash .github/scripts/ubuntu-boundary.sh
```

To use an already extracted Ubuntu Base directory, run `node examples/retry-runbook/verify-ubuntu-sandbox.mjs "$ubuntu_base" --boundary-only`. Full inference remains a separate check.

The boundary probes passed in an Ubuntu 24.04.5 LTS AMD64 guest with kernel `6.8.0-155-generic`, Bubblewrap `0.9.0-1ubuntu0.3`, and AppArmor's system-wide namespace restriction enabled. The same verifier produced a valid draft with unchanged publication on a Debian host using the pinned Ubuntu userspace and model. Both the pinned 1.5B model and a 0.5B retry exceeded the five-minute inference limit under QEMU software emulation. Full Ubuntu verification remains open. Use the manual drafting path for private sources until the synthetic verifier passes end to end on the intended Ubuntu host.

## Run a draft

After [collecting and staging](../docs/CONTENT_GENERATION_WORKFLOW.md#3-create-a-draft), prepare an operator-reviewed prompt at `$draft_directory/prompt.txt` with the [authoring instructions](authoring-v1.md), staged evidence, and a draft skeleton with local paths replaced. Use the staged `sources` directory for `$staged_sources` and the corresponding draft output directory for `$draft_directory`.

```bash
bash instructions/ubuntu-sandbox.sh \
  "$ubuntu_base" "$llama_directory" "$model_file" "$staged_sources" "$draft_directory" \
  /llama/llama-completion --model /model.gguf --file /drafts/prompt.txt \
  --no-conversation --no-display-prompt --no-warmup --ctx-size 8192 \
  --n-predict 2048 --json-schema '{}' \
  > "$draft_directory/model-output.json" 2> "$draft_directory/model-local.log"
```

Treat the result as untrusted draft data. Remove the trailing `[end of text]` console marker if present, then parse the complete JSON document. Restore the original source metadata locally, validate the draft, and send it for human review. Keep the prompt, raw response, and inference log local.

The launcher creates private namespaces, including an isolated network namespace. It clears the inherited environment, drops capabilities, and disables nested user namespaces. The only writable project mount is `/drafts`. The staged input, Ubuntu runtime, llama.cpp binaries, and model are read-only. A private `/proc` and minimal `/dev` support the process. The launcher never mounts the original sources, source map, repository, home directory, or published output. See the [Bubblewrap manual](https://manpages.ubuntu.com/manpages/noble/en/man1/bwrap.1.html) for the namespace and mount options.
