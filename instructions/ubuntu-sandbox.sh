#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s --check\n' "$0"
  printf '       %s <ubuntu-base> <llama.cpp> <model.gguf> <staged-sources> <draft-directory> <command> [args...]\n' "$0"
}

require_bwrap() {
  if (( EUID == 0 )); then
    printf 'Run the authoring sandbox as a regular user.\n' >&2
    exit 2
  fi
  if ! command -v bwrap >/dev/null 2>&1; then
    printf 'Bubblewrap (bwrap) was not found on PATH. See instructions/ubuntu-local-model.md for setup and the manual path.\n' >&2
    exit 1
  fi
}

sandbox_flags=(
  --unshare-all --unshare-user --disable-userns --die-with-parent --new-session
  --cap-drop ALL --clearenv
)

if [[ ${1:-} == --help ]]; then
  usage
  exit 0
fi

if [[ ${1:-} == --check ]] && (( $# == 1 )); then
  require_bwrap
  if ! bwrap "${sandbox_flags[@]}" --ro-bind /usr /usr \
      --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
      --remount-ro / -- /usr/bin/true; then
    printf 'Bubblewrap could not start with the authoring namespace settings. See instructions/ubuntu-local-model.md for host setup and alternatives.\n' >&2
    exit 1
  fi
  printf 'Bubblewrap started with the authoring namespace settings. Run the synthetic verifier before drafting.\n'
  exit 0
fi

if [[ ${1:-} == --check ]] || (( $# < 6 )); then
  usage >&2
  exit 2
fi

require_bwrap
runtime=$(realpath -e -- "$1")
engine=$(realpath -e -- "$2")
model=$(realpath -e -- "$3")
sources=$(realpath -e -- "$4")
drafts=$(realpath -e -- "$5")
shift 5

if [[ ! -x "$runtime/usr/bin/bash" ||
    ! -x "$engine/llama-completion" || ! -f "$model" || ! -d "$sources" || ! -d "$drafts" ]]; then
  printf 'The sandbox requires an existing runtime, model, and staging run.\n' >&2
  exit 2
fi
for readonly_path in "$runtime" "$engine" "$model" "$sources"; do
  if [[ "$readonly_path/" == "$drafts/"* || "$drafts/" == "$readonly_path/"* ]]; then
    printf 'The writable draft directory must be separate from every read-only input.\n' >&2
    exit 2
  fi
done

# All paths and the command are supplied by the operator. Model text is never a shell command.
exec bwrap "${sandbox_flags[@]}" --setenv PATH /usr/bin:/bin \
  --setenv LC_ALL C --setenv LD_LIBRARY_PATH /llama \
  --ro-bind "$runtime/usr" /usr \
  --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --dev /dev --proc /proc \
  --ro-bind "$engine" /llama --ro-bind "$model" /model.gguf \
  --ro-bind "$sources" /sources --bind "$drafts" /drafts \
  --remount-ro / --chdir /drafts -- "$@"
