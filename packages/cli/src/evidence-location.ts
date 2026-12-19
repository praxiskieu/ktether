import { extname } from "node:path";
import MarkdownIt from "markdown-it";
import type { EvidenceLocationIssue, SourceFile, SourceReference } from "@quiz/core";
import { fingerprintSourceBytes } from "./source-manifest.js";

export interface EvidenceLineRange {
  lineStart: number;
  lineEnd: number;
}

export type EvidenceLocationResult =
  | { ok: true; value: EvidenceLineRange }
  | { ok: false; issue: EvidenceLocationIssue };

type EvidenceReference = Pick<SourceReference, "sourceFileId" | "sourceVersion" | "heading" | "lineStart" | "lineEnd">;
type EvidenceSource = Pick<SourceFile, "id" | "path" | "version">;

interface HeadingSection extends EvidenceLineRange {
  level: number;
}

interface HeadingScope {
  lineEnd: number;
  sections: HeadingSection[];
}

const markdownExtensions = new Set([".md", ".markdown", ".mdx"]);
const markdown = new MarkdownIt("commonmark");
// The block parser provides line maps and literal heading text without rendering or expanding inline markup.
markdown.disable("inline");

function indexHeadingSections(text: string, lineCount: number): Map<string, HeadingSection[]> {
  const headings = new Map<string, HeadingSection[]>();
  const scopes: HeadingScope[] = [{ lineEnd: lineCount, sections: [] }];
  const tokens = markdown.parse(text, {});

  for (const [index, token] of tokens.entries()) {
    if (token.nesting === -1) {
      scopes.pop();
      continue;
    }
    if (token.nesting !== 1) continue;

    const scope = scopes.at(-1)!;
    if (token.type === "heading_open" && token.map) {
      const [start] = token.map;
      const level = Number(token.tag.slice(1));
      // A sibling heading closes sections at its own level or deeper.
      while (scope.sections.at(-1) && scope.sections.at(-1)!.level >= level) {
        scope.sections.pop()!.lineEnd = start;
      }

      const section = { level, lineStart: start + 1, lineEnd: scope.lineEnd };
      scope.sections.push(section);
      const heading = tokens[index + 1]?.content;
      if (heading) {
        const matches = headings.get(heading);
        if (matches) matches.push(section);
        else headings.set(heading, [section]);
      }
    }

    // A heading in a list or block quote ends at its container boundary at the latest.
    scopes.push({ lineEnd: token.map?.[1] ?? scope.lineEnd, sections: [] });
  }
  return headings;
}

/** Indexes a fingerprinted byte snapshot for evidence resolution without opening source paths. */
export function createEvidenceLocationResolver(
  { id, path, version }: EvidenceSource,
  bytes: Buffer,
): (reference: EvidenceReference) => EvidenceLocationResult {
  const fail = (code: EvidenceLocationIssue["code"]): EvidenceLocationResult => ({
    ok: false, issue: { code, record: "sourceFile", id },
  });
  if (fingerprintSourceBytes(bytes) !== version) return () => fail("evidence_source_changed");

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return () => fail("evidence_encoding_invalid");
  }

  const lines = text.split(/\r\n|\r|\n/);
  const lineCount = lines.length - (lines.at(-1) === "" ? 1 : 0);
  const supportsHeadings = markdownExtensions.has(extname(path).toLowerCase());
  let headings: Map<string, HeadingSection[]> | undefined;

  return ({ sourceFileId, sourceVersion, heading, lineStart, lineEnd }) => {
    if (sourceFileId !== id || sourceVersion !== version) return fail("evidence_source_mismatch");

    let range: EvidenceLineRange | undefined;
    if (lineStart !== undefined || lineEnd !== undefined || heading === undefined) {
      if (lineStart === undefined || lineEnd === undefined
        || !Number.isSafeInteger(lineStart) || !Number.isSafeInteger(lineEnd)
        || lineStart < 1 || lineEnd < lineStart || lineEnd > lineCount) {
        return fail("evidence_line_range_invalid");
      }
      range = { lineStart, lineEnd };
    }

    if (heading === undefined) return { ok: true, value: range! };
    if (!supportsHeadings) return fail("evidence_heading_unsupported");

    headings ??= indexHeadingSections(text, lineCount);
    const matches = headings.get(heading);
    if (!matches) return fail("evidence_heading_missing");
    if (matches.length > 1) return fail("evidence_heading_ambiguous");

    const section = matches[0];
    if (range && (range.lineStart < section.lineStart || range.lineEnd > section.lineEnd)) {
      return fail("evidence_location_conflict");
    }
    return { ok: true, value: range ?? { lineStart: section.lineStart, lineEnd: section.lineEnd } };
  };
}
