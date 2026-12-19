#!/usr/bin/env bash
set -euo pipefail

if (( $# < 5 )); then
  printf 'Usage: %s <ubuntu-base> <llama.cpp> <model.gguf> <staged-sources> <draft-directory> <command> [args...]\n' "$0" >&2
  exit 2
fi

runtime=$(realpath -e -- "$1")
engine=$(realpath -e -- "$2")
model=$(realpath -e -- "$3")
sources=$(realpath -e -- "$4")
drafts=$(realpath -e -- "$5")
shift 5

if (( $# == 0 || EUID == 0 )) || [[ ! -x "$runtime/usr/bin/bash" ||
    ! -x "$engine/llama-completion" || ! -f "$model" || ! -d "$sources" || ! -d "$drafts" ]]; then
  printf 'The sandbox requires an unprivileged user and an existing runtime, model, and staging run.\n' >&2
  exit 2
fi
for readonly_path in "$runtime" "$engine" "$model" "$sources"; do
  if [[ "$readonly_path/" == "$drafts/"* || "$drafts/" == "$readonly_path/"* ]]; then
    printf 'The writable draft directory must be separate from every read-only input.\n' >&2
    exit 2
  fi
done

# All paths and the command are supplied by the operator. Model text is never a shell command.
exec bwrap --unshare-all --unshare-user --disable-userns --die-with-parent --new-session \
  --cap-drop ALL --clearenv --setenv PATH /usr/bin:/bin \
  --setenv LC_ALL C --setenv LD_LIBRARY_PATH /llama \
  --ro-bind "$runtime/usr" /usr \
  --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --dev /dev --proc /proc \
  --ro-bind "$engine" /llama --ro-bind "$model" /model.gguf \
  --ro-bind "$sources" /sources --bind "$drafts" /drafts \
  --remount-ro / --chdir /drafts -- "$@"
