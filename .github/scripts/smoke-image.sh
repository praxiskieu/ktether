#!/usr/bin/env bash
set -euo pipefail

image=${1:?Pass the image tag to verify.}
container=$(docker run --detach --network none --health-interval 1s --health-start-period 10s "$image")
trap 'docker rm --force "$container" >/dev/null' EXIT

status=
for ((attempt = 0; attempt < 30; attempt++)); do
  status=$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")
  if [[ "$status" != "running starting" ]]; then break; fi
  sleep 1
done
if [[ "$status" != "running healthy" ]]; then
  printf 'Learner container did not become healthy (%s).\n' "$status" >&2
  exit 1
fi

docker exec --interactive "$container" node --input-type=module - <<'NODE'
import assert from "node:assert/strict";

assert.equal(process.getuid(), 1000);
assert.equal(process.getgid(), 1000);
const base = `http://127.0.0.1:${process.env.PORT}`;

async function get(path) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(5000) });
  assert.ok(response.ok, `Expected a successful response from ${path}.`);
  return response;
}

const home = await get("/");
const scriptPath = (await home.text()).match(/<script[^>]+src="([^"]+)"/)?.[1];
assert.ok(scriptPath?.startsWith("/assets/"), "Expected a built browser asset.");
assert.match((await get(scriptPath)).headers.get("content-type") ?? "", /javascript/);

const summaries = await (await get("/api/v1/quizzes")).json();
assert.ok(Array.isArray(summaries) && summaries.length > 0, "Expected a bundled quiz in the catalogue.");
const first = summaries[0];
assert.ok(first.questionCount > 0, "Expected approved questions in the bundled quiz.");
const { quiz } = await (await get(`/api/v1/quizzes/${encodeURIComponent(first.id)}`)).json();
assert.ok(quiz.id === first.id && quiz.questionIds.length === first.questionCount, "The catalogue and quiz detail disagree.");
console.log("Learner image passed health, non-root, browser asset, and catalogue checks.");
NODE
