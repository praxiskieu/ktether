# Restricted local drafting on macOS 14 or later

**Verification pending. Use manual drafting for private sources on macOS.** This candidate setup uses [Lima 2.1.1](https://github.com/lima-vm/lima/releases/tag/v2.1.1) with Apple Virtualization.framework and an Ubuntu 24.04 guest of the same CPU architecture as the Mac. Lima's plain mode disables filesystem sharing, dynamic port forwarding, and SSH agent forwarding. Bubblewrap inside the guest provides the drafting process's filesystem and network boundary. The guest's management connection is used for setup and transferring the synthetic test files. [Lima VZ](https://lima-vm.io/docs/config/vmtype/vz/), [Lima plain mode](https://lima-vm.io/docs/config/plain/).

The hosted macOS CI row checks the application and Chromium flow. Run the Lima VZ verification below on a Mac that can start a VZ guest. GitHub-hosted arm64 runners lack nested virtualization. [GitHub runner limitations](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#limitations-for-arm64-macos-runners)

## Start and check a fresh guest

Install Lima on the Mac. From a checkout whose current commit contains this runbook and verifier, start a new instance with the [plain VZ template](macos-lima.yaml). Keep the test instance free of private files and credentials.

```bash
sw_vers
uname -m
limactl --version
limactl validate instructions/macos-lima.yaml
limactl start --name=quiz-mvp-020 instructions/macos-lima.yaml
limactl list quiz-mvp-020
```

Create a host-only marker, then check that the guest cannot read it and has no shared filesystem mounts or SSH agent socket. Stop on any failure.

```bash
probe_dir=$(mktemp -d)
probe_dir=$(cd "$probe_dir" && pwd -P)
printf '%s\n' 'SYNTHETIC-QUIZ-HOST-MARKER' > "$probe_dir/host-only.txt"
limactl shell --workdir / quiz-mvp-020 bash -ec '
  test ! -e "$1"
  test -z "${SSH_AUTH_SOCK:-}"
  filesystems=$(findmnt -rn -o FSTYPE)
  if grep -Eq "^(virtiofs|9p)$|sshfs" <<< "$filesystems"; then exit 1; fi
  printf "%s\n" "Guest has no shared filesystem mounts or access to the host marker."
' bash "$probe_dir/host-only.txt"
```

Copy a committed source archive to the guest using Lima's explicit copy operation. This archive includes the synthetic retry-runbook files and excludes the working tree, Git history, and local dependencies.

```bash
git archive --format=tar.gz -o "$probe_dir/quiz.tar.gz" HEAD
limactl copy "$probe_dir/quiz.tar.gz" quiz-mvp-020:/tmp/quiz-mvp-020.tar.gz
limactl shell --workdir / quiz-mvp-020
```

## Prepare the guest runtime

Run the remaining commands in the guest as the regular user. Install Git, Bubblewrap, and the repository's pinned Node.js and npm for the guest architecture. Unpack the code and build the workspaces.

```bash
sudo apt-get update
sudo apt-get install git bubblewrap libatomic1
mkdir -m 700 "$HOME/quiz-mvp-020"
tar -xzf /tmp/quiz-mvp-020.tar.gz -C "$HOME/quiz-mvp-020"
cd "$HOME/quiz-mvp-020"
node --version
npm --version
npm ci
npm run build
```

Set up Bubblewrap and the pinned Qwen GGUF using the [Ubuntu runbook](ubuntu-local-model.md#prepare-the-runtime). Set `model_file` to the verified GGUF path. On an Intel Mac the AMD64 artifacts in that runbook apply unchanged. On Apple Silicon, use the ARM64 Ubuntu Base archive from the [same Ubuntu release](https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/) and verify it against the release's published SHA-256 sums. Set `ubuntu_base` to its extracted directory and compile the same llama.cpp tag inside the ARM64 guest:

```bash
sudo apt-get install build-essential cmake
git clone --branch b8157 --depth 1 https://github.com/ggml-org/llama.cpp.git "$HOME/llama-b8157"
cmake -S "$HOME/llama-b8157" -B "$HOME/llama-b8157/build" \
  -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_BACKEND_DL=OFF \
  -DGGML_OPENMP=OFF -DGGML_RPC=OFF -DLLAMA_CURL=OFF -DLLAMA_BUILD_TESTS=OFF
cmake --build "$HOME/llama-b8157/build" --target llama-completion --parallel 2
llama_directory="$HOME/llama-b8157/build/bin"
```

For the ARM64 runtime, use `apt download libstdc++6 libgcc-s1` in a clean download directory and extract those packages into `$ubuntu_base` with `dpkg-deb -x`. For AMD64, set `ubuntu_base` and `llama_directory` to the extracted directories described in the Ubuntu runbook. The verifier starts the CPU binary inside Bubblewrap.

## Run the Markdown verification

Record the guest versions and run the shared verifier.

```bash
cat /etc/os-release
uname -rm
dpkg-query -W bubblewrap
git -C "$HOME/llama-b8157" rev-parse HEAD  # Source builds only
node examples/retry-runbook/verify-ubuntu-sandbox.mjs \
  "$ubuntu_base" "$llama_directory" "$model_file" --markdown
```

A pass requires the host marker probe and a successful verifier exit. The verifier reads the staged Markdown, denies access to the unselected guest file and publication path, denies outbound connections, and validates an evidence-linked draft from the runbook. It also verifies that the published synthetic fixture stayed byte-identical. Record the macOS build, Mac architecture, Lima version, guest kernel, Bubblewrap package version, llama.cpp revision or release, model checksum, and verifier result. Stop the test instance with `limactl stop quiz-mvp-020` when finished.

Lima 2.1.1 accepted the template on Linux, where the VZ driver was unavailable. The Markdown verifier passed on Linux with Bubblewrap, llama.cpp b8157, and the pinned Qwen2.5-1.5B-Instruct Q4_K_M model. The VZ boot, host marker check, and guest verifier still need to run on a supported Mac. [MVP-019](../docs/MVP_TASKS.md#mvp-019) also remains open.
