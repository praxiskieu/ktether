#!/usr/bin/env bash
set -euo pipefail

image=${1:?Pass a tag for the CI image.}
context=$(mktemp -d)
fixture=
cleanup() {
  rm -rf -- "$context"
  if [[ -n "$fixture" ]]; then rm -rf -- "$fixture"; fi
}
trap cleanup EXIT

fixture=$(node --input-type=module -e '
  import { prepareDemoWorkspace } from "./examples/retry-runbook/demo.mjs";
  console.log(await prepareDemoWorkspace());
')

git ls-files -z -- Dockerfile .dockerignore LICENSE NOTICE package.json package-lock.json tsconfig.base.json apps packages \
  | tar -cf - --null -T - \
  | tar -xf - -C "$context"
mkdir "$context/published"
# Exercise a deployment allowlist entry with the demo's synthetic package.
cp "$fixture/published/retry-quiz.json" "$context/published/ktether-developer-50.json"

docker buildx build --check "$context"
docker build --pull --tag "$image" "$context"
