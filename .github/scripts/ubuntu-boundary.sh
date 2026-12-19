#!/usr/bin/env bash
set -euo pipefail

. /etc/os-release
if [[ "$ID" != "ubuntu" || "$VERSION_ID" != "24.04" || "$(uname -m)" != "x86_64" ]]; then
  printf '%s\n' 'This probe expects Ubuntu 24.04 x86-64.' >&2
  exit 1
fi

test "$(sysctl -n kernel.apparmor_restrict_unprivileged_userns)" = 1
sysctl kernel.apparmor_restrict_unprivileged_userns
uname -rm
dpkg-query -W bubblewrap

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
archive="ubuntu-base-24.04.5-base-amd64.tar.gz"
digest="e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86"
curl --fail --silent --show-error --location --retry 3 --max-time 120 \
  "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/$archive" --output "$scratch/$archive"
printf '%s  %s\n' "$digest" "$scratch/$archive" | sha256sum --check
mkdir "$scratch/runtime"
tar -xzf "$scratch/$archive" -C "$scratch/runtime"

node examples/retry-runbook/verify-ubuntu-sandbox.mjs "$scratch/runtime" --boundary-only
