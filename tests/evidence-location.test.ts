import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { createEvidenceLocationResolver } from "../packages/cli/src/index.js";
import { formatValidationErrors, validationFailure } from "../packages/core/src/index.js";

const sourceFileId = "source-retry";

function examples(bytes: Buffer, path = "retry.md", recordedBytes = bytes) {
  const sourceVersion = `sha256:${createHash("sha256").update(recordedBytes).digest("hex")}`;
  const resolve = createEvidenceLocationResolver({ id: sourceFileId, path, version: sourceVersion }, bytes);
  return (location: { heading?: string; lineStart?: number; lineEnd?: number; sourceVersion?: string }) =>
    resolve({ sourceFileId, sourceVersion, ...location });
}

test("resolves literal CommonMark headings, Setext markers, and section boundaries", () => {
  const resolve = examples(Buffer.from([
    "# Retry **policy** ###",
    "",
    "Details",
    "-------",
    "Retry details",
    "# Handoff",
    "Handoff details",
  ].join("\r\n")), "retry.MD");

  expect(resolve({ heading: "Retry **policy**" })).toEqual({ ok: true, value: { lineStart: 1, lineEnd: 5 } });
  expect(resolve({ heading: "Details" })).toEqual({ ok: true, value: { lineStart: 3, lineEnd: 5 } });
  expect(resolve({ heading: "retry **policy**" })).toMatchObject({ ok: false, issue: { code: "evidence_heading_missing" } });
});

test("ignores heading-shaped text in code and comments and scopes headings inside containers", () => {
  const resolve = examples(Buffer.from([
    "# Retry",
    "```md",
    "# Retry",
    "```",
    "<!--",
    "# Retry",
    "-->",
    "> # Nested",
    "> Nested details",
    "",
    "Outside the quote",
  ].join("\n")));

  expect(resolve({ heading: "Retry" })).toEqual({ ok: true, value: { lineStart: 1, lineEnd: 11 } });
  expect(resolve({ heading: "Nested" })).toEqual({ ok: true, value: { lineStart: 8, lineEnd: 9 } });
});

test("fails a repeated heading even when the reference also gives a range", () => {
  const resolve = examples(Buffer.from("# Retry\nFirst\n## Retry\nSecond\n"));
  const issue = { ok: false, issue: { code: "evidence_heading_ambiguous" } };
  expect(resolve({ heading: "Retry" })).toMatchObject(issue);
  expect(resolve({ heading: "Retry", lineStart: 3, lineEnd: 4 })).toMatchObject(issue);
  expect(resolve({ lineStart: 3, lineEnd: 4 })).toEqual({ ok: true, value: { lineStart: 3, lineEnd: 4 } });
});

test("checks that both forms refer to lines entirely within the named section", () => {
  const resolve = examples(Buffer.from("# Retry\nRetry details\n# Handoff\nHandoff details"));
  expect(resolve({ heading: "Retry", lineStart: 2, lineEnd: 2 }))
    .toEqual({ ok: true, value: { lineStart: 2, lineEnd: 2 } });
  expect(resolve({ heading: "Retry", lineStart: 2, lineEnd: 3 }))
    .toMatchObject({ ok: false, issue: { code: "evidence_location_conflict" } });
});

test.each([
  {},
  { lineStart: 1 },
  { lineEnd: 1 },
  { lineStart: 0, lineEnd: 1 },
  { lineStart: 2, lineEnd: 1 },
  { lineStart: 1.5, lineEnd: 2 },
  { lineStart: 1, lineEnd: 3 },
])("rejects invalid bounds %j without counting the terminal newline as an extra line", (location) => {
  expect(examples(Buffer.from("one\rtwo\n"), "policy.json")(location))
    .toMatchObject({ ok: false, issue: { code: "evidence_line_range_invalid" } });
});

test("requires line ranges for non-Markdown files and has no lines in an empty source", () => {
  const resolve = examples(Buffer.from("# Heading\nDetail"), "policy.txt");
  expect(resolve({ heading: "Heading" })).toMatchObject({ ok: false, issue: { code: "evidence_heading_unsupported" } });
  expect(resolve({ lineStart: 1, lineEnd: 2 })).toEqual({ ok: true, value: { lineStart: 1, lineEnd: 2 } });
  expect(examples(Buffer.alloc(0))({ lineStart: 1, lineEnd: 1 }))
    .toMatchObject({ ok: false, issue: { code: "evidence_line_range_invalid" } });
});

test("checks the recorded fingerprint and UTF-8 before reading locations", () => {
  expect(examples(Buffer.from("# Changed"), "retry.md", Buffer.from("# Original"))({ heading: "Changed" }))
    .toMatchObject({ ok: false, issue: { code: "evidence_source_changed" } });
  expect(examples(Buffer.from("# Retry"))({ heading: "Retry", sourceVersion: "sha256:other" }))
    .toMatchObject({ ok: false, issue: { code: "evidence_source_mismatch" } });
  expect(examples(Buffer.from([0xff]))({ lineStart: 1, lineEnd: 1 }))
    .toMatchObject({ ok: false, issue: { code: "evidence_encoding_invalid" } });
});

test("formats diagnostic codes and source IDs without heading text or source paths", () => {
  const marker = "SYNTHETIC-PRIVATE-MARKER";
  const result = examples(Buffer.from("# Retry"), `/synthetic/${marker}.md`)({ heading: marker });
  if (result.ok) throw new Error("Expected a missing heading.");

  const message = formatValidationErrors(validationFailure("reviewed", [result.issue]));
  expect(message).toContain("evidence_heading_missing (sourceFile source-retry)");
  expect(message).not.toContain(marker);
});
