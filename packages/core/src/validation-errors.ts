export type ValidationStage =
  | "cli" | "config" | "collect" | "stage" | "draft" | "review" | "reviewed" | "export" | "published" | "check-sources"
  | "backup" | "restore";

export type ValidationRecord =
  | "project" | "sourceSet" | "sourceRoot" | "sourceFile" | "topic" | "generationRun"
  | "contentWorkflow" | "engineeringProcess" | "quiz" | "question" | "publishedFile";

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

export interface SourcePathIssue {
  code: "source_outside_root" | "source_symlink" | "source_not_regular"
    | "source_path_changed" | "source_unreadable" | "source_missing" | "source_open_unsupported"
    | "source_excluded" | "source_unsupported" | "source_git_ignore_failed" | "source_git_head_failed"
    | "source_file_too_large" | "source_count_limit" | "source_total_limit";
  record: "sourceRoot";
  id: string;
}

export interface SourceChangeIssue {
  code: "source_content_changed" | "source_missing" | "source_unreadable";
  record: "sourceFile";
  id: string;
  affectedQuestionIds: string[];
}

export interface EvidenceLocationIssue {
  code: "evidence_source_mismatch" | "evidence_source_changed" | "evidence_encoding_invalid"
    | "evidence_heading_unsupported" | "evidence_heading_missing" | "evidence_heading_ambiguous"
    | "evidence_line_range_invalid" | "evidence_location_conflict";
  record: "sourceFile" | "question" | "engineeringProcess";
  id: string;
  field?: "sourceRefs";
  relatedId?: string;
}

export type ValidationIssue =
  | { code: "invalid_json"; line?: number; column?: number }
  | { code: "published_directory_unreadable" }
  | { code: "published_file_unreadable" | "published_file_invalid"; record: "publishedFile"; id: string }
  | { code: "published_quiz_duplicate"; record: "quiz"; id: string }
  | { code: "evidence_unresolved"; record: "question"; id: string; field: "evidenceGap" }
  | { code: "review_question_missing" | "review_candidate_invalid"; record: "question"; id: string }
  | { code: "export_no_approved_questions" | "export_previous_quiz_mismatch" | "export_content_version_required";
    record: "quiz"; id: string }
  | { code: "config_unreadable" | "input_unreadable" | "invalid_arguments" | "source_workspace_unreadable" | "source_manifest_write_failed"
    | "source_manifest_unreadable" | "source_manifest_invalid" | "stage_source_changed" | "stage_write_failed"
    | "review_terminal_required" | "review_input_outside_drafts" | "review_input_changed" | "review_preview_mismatch"
    | "review_write_conflict" | "review_write_failed" | "export_unsafe_filename"
    | "export_output_outside_published" | "export_destination_unsafe" | "export_destination_changed"
    | "export_write_conflict" | "export_write_failed" | "backup_destination_invalid"
    | "backup_input_unreadable" | "backup_write_failed" | "backup_retention_invalid" | "backup_write_conflict"
    | "restore_snapshot_invalid" | "restore_destination_invalid" | "restore_write_failed" }
  | SourcePathIssue
  | SourceChangeIssue
  | EvidenceLocationIssue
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
  backup_destination_invalid: "Choose an existing local directory outside the project and every source root.",
  backup_input_unreadable: "Check access to the configured files and stop writes to the workspace before retrying.",
  backup_write_failed: "Check destination access and available space before retrying.",
  backup_write_conflict: "This project has a backup lock in the destination. Retry after the current backup finishes.",
  backup_retention_invalid: "Choose a positive whole number of snapshots to retain.",
  restore_snapshot_invalid: "Use a complete snapshot with a valid manifest and matching file hashes.",
  restore_destination_invalid: "Choose a new or empty local directory with an existing parent, separate from the snapshot.",
  restore_write_failed: "Check destination access and available space before retrying.",
  published_directory_unreadable: "Check that --published points to a readable directory and is not a symbolic link.",
  published_file_unreadable: "Use a readable, regular UTF-8 JSON file in the published directory.",
  published_file_invalid: "Replace this file with a valid approved export.",
  published_quiz_duplicate: "Keep one valid published package for this quiz ID.",
  config_unreadable: "Check that the configuration is a readable UTF-8 file.",
  input_unreadable: "Check that --input points to a readable UTF-8 JSON file.",
  invalid_arguments: "Use the command and options shown in the usage text.",
  review_question_missing: "Choose a question ID from the review document.",
  review_candidate_invalid: "Check that the question and its review context contain valid JSON values.",
  review_terminal_required: "Open a local terminal to display a review candidate.",
  review_input_outside_drafts: "Choose a review file in the configured drafts directory.",
  review_input_changed: "The review file or candidate changed. Display it again before recording a decision.",
  review_preview_mismatch: "Use the exact batch preview from the current draft, decision, reviewer, and exclusions. If anything changed, generate a new preview and review it.",
  review_write_conflict: "A review lock exists for this file. Wait for the writer or see the deployment runbook for stale-lock recovery.",
  review_write_failed: "The review decision could not be saved. Check write access to the draft directory.",
  export_no_approved_questions: "Review and approve at least one question before exporting.",
  export_previous_quiz_mismatch: "Compare the export with the previous package for this quiz.",
  export_content_version_required: "Assign a new quiz content version before exporting changed content.",
  export_unsafe_filename: "Use a quiz ID with a safe filename format.",
  export_output_outside_published: "Use the published output directory in the project configuration.",
  export_destination_unsafe: "Choose a published destination that is a regular local file or is absent.",
  export_destination_changed: "The published destination changed during export. Run export again.",
  export_write_conflict: "An export lock exists for this quiz. Wait for the writer or see the deployment runbook for stale-lock recovery.",
  export_write_failed: "The package could not be published. Check write access to the published directory.",
  source_outside_root: "Select a relative path within the configured source root.",
  source_symlink: "Use the original path for the source root or selection.",
  source_not_regular: "Use a directory for a source root and a regular file or directory for a selection.",
  source_path_changed: "Resolve the source selections again after the filesystem change.",
  source_unreadable: "Check that the selected source exists and is readable.",
  source_missing: "Check that the recorded source file still exists.",
  source_content_changed: "Review the affected questions against the current source.",
  source_open_unsupported: "Use a platform that supports no-follow, nonblocking source opens.",
  source_excluded: "Choose a source outside the excluded paths and Git ignore rules.",
  source_unsupported: "Choose a UTF-8 text file with an allowed extension.",
  source_git_ignore_failed: "Check that Git is installed and can read the repository ignore rules.",
  source_git_head_failed: "Check that Git can read the source repository and its HEAD.",
  source_manifest_write_failed: "Check that the inputs directory and manifest are writable local paths.",
  source_manifest_unreadable: "Run collect to create a readable local source manifest.",
  source_manifest_invalid: "Run collect to replace the invalid source manifest.",
  stage_source_changed: "Review changes to the selected sources and run collect again before staging.",
  stage_write_failed: "Check that the staging and drafts directories are writable local paths.",
  source_file_too_large: "Choose source files no larger than 1 MiB each.",
  source_count_limit: "Reduce the selection to 200 files or fewer.",
  source_total_limit: "Reduce the selection to 20 MiB or fewer.",
  source_workspace_unreadable: "Check access to the project and its quiz output directories.",
  evidence_source_mismatch: "Use the referenced source file and its recorded version.",
  evidence_unresolved: "Resolve the evidence gap before approving this question.",
  evidence_source_changed: "Check the source bytes against the recorded fingerprint.",
  evidence_encoding_invalid: "Use a UTF-8 text source.",
  evidence_heading_unsupported: "Use a line range for this source format.",
  evidence_heading_missing: "Use the exact Markdown heading text or a line range.",
  evidence_heading_ambiguous: "Use a line range for the repeated Markdown heading.",
  evidence_line_range_invalid: "Use an ordered, 1-based inclusive range within the source.",
  evidence_location_conflict: "Choose a line range within the cited Markdown section.",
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
      if ("affectedQuestionIds" in issue) {
        return { ...issue, id: safeIdentifier(issue.id), affectedQuestionIds: issue.affectedQuestionIds.map(safeIdentifier) };
      }
      if ("relatedId" in issue && issue.relatedId !== undefined) {
        return { ...issue, id: safeIdentifier(issue.id), relatedId: safeIdentifier(issue.relatedId) };
      }
      return "id" in issue && issue.id !== undefined ? { ...issue, id: safeIdentifier(issue.id) } : issue;
    }),
  };
}

export type ValidationResult<T> = { ok: true; value: T } | ValidationFailure;

export function parseValidationJson(text: string, stage: ValidationStage): ValidationResult<unknown> {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (error) {
    // V8 may include input text in the message. Retain only an optional numeric location.
    const location = error instanceof SyntaxError
      ? /\(line ([1-9]\d{0,8}) column ([1-9]\d{0,8})\)$/.exec(error.message)
      : null;
    const issue: ValidationIssue = location
      ? { code: "invalid_json", line: Number(location[1]), column: Number(location[2]) }
      : { code: "invalid_json" };
    return validationFailure(stage, [issue]);
  }
}

/** Formats safe projected diagnostics. Never accepts a raw input document or exception. */
export function formatValidationErrors({ stage, issues }: ValidationFailure): string {
  return issues.map((issue) => {
    const details: string[] = [];
    if ("record" in issue && issue.record && issue.id !== undefined) {
      details.push(`${issue.record} ${safeIdentifier(issue.id)}`);
    }
    if ("field" in issue && typeof issue.field === "string" && /^[A-Za-z][A-Za-z0-9.]{0,79}$/.test(issue.field)) {
      details.push(issue.field);
    }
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
    if ("affectedQuestionIds" in issue) {
      details.push(`affected question IDs ${issue.affectedQuestionIds.map(safeIdentifier).join(", ")}`);
    }
    const context = details.length === 0 ? "" : ` (${details.join(", ")})`;
    const message = stage === "config" && issue.code === "schema_invalid"
      ? "Check the field against the project configuration contract."
      : messages[issue.code];
    return `[${stage}] ${issue.code}${context} — ${message}`;
  }).join("\n");
}
