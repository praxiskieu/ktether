export type ValidationStage = "draft" | "reviewed" | "published";

export type ValidationRecord =
  | "sourceSet" | "sourceRoot" | "sourceFile" | "topic" | "generationRun"
  | "contentWorkflow" | "engineeringProcess" | "quiz" | "question";

export interface ContentRelationshipIssue {
  code: "duplicate_id" | "unknown_id" | "unlisted_question" | "cross_topic_process" | "source_version_mismatch";
  record: ValidationRecord;
  id: string;
  field: string;
  relatedId?: string;
}

interface SchemaIssue {
  code: "schema_invalid";
  path: string;
  keyword: string;
  record?: ValidationRecord;
  id?: string;
}

interface ApprovalIntegrityIssue {
  code: "approval_content_changed";
  record: "question";
  id: string;
  field: "review.contentDigest";
}

export type ValidationIssue =
  | { code: "invalid_json"; line?: number; column?: number }
  | SchemaIssue
  | ContentRelationshipIssue
  | ApprovalIntegrityIssue;

export interface ValidationFailure {
  ok: false;
  stage: ValidationStage;
  issues: ValidationIssue[];
}

const messages: Record<ValidationIssue["code"], string> = {
  invalid_json: "Fix the JSON syntax and try again.",
  schema_invalid: "Check the field against the quiz schema.",
  duplicate_id: "Use a unique ID within this record or list.",
  unknown_id: "Update the reference to an ID that exists in the package.",
  unlisted_question: "Add the question ID to the quiz list or remove the question.",
  cross_topic_process: "Link a process that belongs to the quiz topic.",
  source_version_mismatch: "Bring the reference and recorded source version into agreement.",
  approval_content_changed: "Review the question again and record a new human decision.",
};

function safeIdentifier(id: string): string {
  // IDs are operational labels. Omit free-form values and recognizable credential strings.
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$/.test(id)
    || /^(?:gh[pousr]_|github_pat_|glpat-|npm_|sk[-_]|AKIA|ASIA)/i.test(id)
    || /(?:^|[_.-])(?:secret|token|password|credential|api[-_]?key)(?:[_.-]|$)/i.test(id)) {
    return "[redacted]";
  }
  return id;
}

export function validationFailure(stage: ValidationStage, issues: ValidationIssue[]): ValidationFailure {
  return {
    ok: false,
    stage,
    issues: issues.map((issue) => {
      if ("relatedId" in issue && issue.relatedId !== undefined) {
        return { ...issue, id: safeIdentifier(issue.id), relatedId: safeIdentifier(issue.relatedId) };
      }
      return "id" in issue && issue.id !== undefined ? { ...issue, id: safeIdentifier(issue.id) } : issue;
    }),
  };
}

/** Formats safe projected diagnostics. Never accepts a raw input document or exception. */
export function formatValidationErrors({ stage, issues }: ValidationFailure): string {
  return issues.map((issue) => {
    const details: string[] = [];
    if ("record" in issue && issue.record && issue.id !== undefined) {
      details.push(`${issue.record} ${safeIdentifier(issue.id)}`);
    }
    if ("field" in issue && /^[A-Za-z][A-Za-z0-9.]{0,79}$/.test(issue.field)) details.push(issue.field);
    if (issue.code === "invalid_json" && issue.line !== undefined && issue.column !== undefined) {
      details.push(`line ${issue.line}, column ${issue.column}`);
    }
    if ("path" in issue) {
      const pointer = issue.path.length <= 160 && /^(?:\/[A-Za-z0-9]+)+$/.test(issue.path)
        ? issue.path
        : "/";
      details.push(pointer);
    }
    if ("relatedId" in issue && issue.relatedId !== undefined) {
      details.push(`related ID ${safeIdentifier(issue.relatedId)}`);
    }
    const context = details.length === 0 ? "" : ` (${details.join(", ")})`;
    return `[${stage}] ${issue.code}${context} — ${messages[issue.code]}`;
  }).join("\n");
}
