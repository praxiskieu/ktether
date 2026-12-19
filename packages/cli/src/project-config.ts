import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, normalize, parse, relative, resolve, sep } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import {
  parseValidationJson,
  validationFailure,
  type CollectionConfig,
  type SourceRoot,
  type Topic,
  type ValidationIssue,
  type ValidationResult,
} from "@quiz/core";
import draftSchema from "@quiz/core/schemas/draft.schema.json" with { type: "json" };

interface SourceSelection {
  rootId: string;
  path: string;
}

const workspaceKeys = ["inputs", "drafts", "published"] as const;
type WorkspacePaths = Record<(typeof workspaceKeys)[number], string>;

interface ProjectConfigFile {
  projectId: string;
  sourceRoots: SourceRoot[];
  selectedPaths: SourceSelection[];
  topic: Topic;
  requestedQuestionCount: number;
  paths: WorkspacePaths;
  collectionConfig?: Partial<CollectionConfig>;
  server?: { port?: number };
}

export interface ProjectConfig extends Omit<ProjectConfigFile, "selectedPaths" | "collectionConfig" | "server"> {
  configPath: string;
  projectDirectory: string;
  selectedPaths: Array<SourceSelection & { absolutePath: string }>;
  collectionConfig: CollectionConfig;
  server: { host: "127.0.0.1"; port: number };
}

const defaults: CollectionConfig = {
  additionalExtensions: [],
  maxFileBytes: 1048576,
  maxFiles: 200,
  maxTotalBytes: 20971520,
};

const draftDefs = `${draftSchema.$id}#/$defs`;
const nonBlankString = { $ref: `${draftDefs}/nonBlankString` };
const pathString = { type: "string", allOf: [nonBlankString], pattern: "^[^\\u0000]+$" };
const ajv = new Ajv2020({ strict: true, allErrors: true, ownProperties: true });
formats.default(ajv, ["date-time"]);
// The config uses field definitions from the draft contract, never the full draft document.
ajv.addSchema(draftSchema);
const validateConfig = ajv.compile<ProjectConfigFile>({
  type: "object",
  required: ["projectId", "sourceRoots", "selectedPaths", "topic", "requestedQuestionCount", "paths"],
  properties: {
    projectId: nonBlankString,
    sourceRoots: {
      type: "array", minItems: 1,
      items: { $ref: `${draftDefs}/sourceRoot`, type: "object", properties: { path: pathString } },
    },
    selectedPaths: {
      type: "array", minItems: 1,
      items: {
        type: "object",
        required: ["rootId", "path"],
        properties: { rootId: nonBlankString, path: pathString },
      },
    },
    topic: { $ref: `${draftDefs}/topic` },
    requestedQuestionCount: {
      $ref: `${draftDefs}/positiveInteger`, type: "integer", maximum: Number.MAX_SAFE_INTEGER,
    },
    paths: {
      type: "object",
      required: [...workspaceKeys],
      properties: { inputs: pathString, drafts: pathString, published: pathString },
    },
    collectionConfig: {
      type: "object",
      properties: {
        additionalExtensions: {
          type: "array",
          items: { type: "string", pattern: "^\\.[A-Za-z0-9][A-Za-z0-9_.+-]*$" },
        },
        maxFileBytes: { $ref: `${draftDefs}/collectionConfig/properties/maxFileBytes` },
        maxFiles: { $ref: `${draftDefs}/collectionConfig/properties/maxFiles` },
        maxTotalBytes: { $ref: `${draftDefs}/collectionConfig/properties/maxTotalBytes` },
      },
    },
    server: {
      type: "object",
      additionalProperties: false,
      properties: { port: { type: "integer", minimum: 1, maximum: 65535 } },
    },
  },
});

function isContained(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function scopedPath(parent: string, path: string): string | undefined {
  if (parse(path).root !== "") return;
  const absolute = resolve(parent, path);
  if (isContained(parent, absolute)) return absolute;
}

function resolveConfig(input: ProjectConfigFile, configPath: string): ValidationResult<ProjectConfig> {
  const projectDirectory = dirname(configPath);
  const issues: ValidationIssue[] = [];
  const roots = new Map<string, string>();
  for (const [index, root] of input.sourceRoots.entries()) {
    if (roots.has(root.id)) {
      issues.push({ code: "duplicate_id", record: "sourceRoot", id: root.id, field: "id" });
    } else {
      roots.set(root.id, normalize(root.path));
    }
    if (!isAbsolute(root.path)) {
      issues.push({ code: "schema_invalid", path: `/sourceRoots/${index}/path`, keyword: "absolutePath" });
    }
  }

  const selectedPaths: ProjectConfig["selectedPaths"] = [];
  for (const [index, selection] of input.selectedPaths.entries()) {
    const root = roots.get(selection.rootId);
    if (root === undefined) {
      issues.push({
        code: "unknown_id", record: "project", id: input.projectId,
        field: "selectedPaths.rootId", relatedId: selection.rootId,
      });
      continue;
    }
    const absolutePath = scopedPath(root, selection.path);
    if (absolutePath === undefined) {
      issues.push({ code: "schema_invalid", path: `/selectedPaths/${index}/path`, keyword: "containedRelativePath" });
      continue;
    }
    selectedPaths.push({ rootId: selection.rootId, path: relative(root, absolutePath) || ".", absolutePath });
  }

  const paths: WorkspacePaths = { inputs: "", drafts: "", published: "" };
  for (const [index, key] of workspaceKeys.entries()) {
    const absolute = scopedPath(projectDirectory, input.paths[key]);
    if (absolute === undefined || relative(projectDirectory, absolute) === "") {
      issues.push({ code: "schema_invalid", path: `/paths/${key}`, keyword: "workspaceRelativePath" });
      continue;
    }
    for (const otherKey of workspaceKeys.slice(0, index)) {
      const other = paths[otherKey];
      if (other && (isContained(other, absolute) || isContained(absolute, other))) {
        issues.push({ code: "schema_invalid", path: `/paths/${key}`, keyword: "workspaceOverlap" });
        break;
      }
    }
    paths[key] = absolute;
  }

  if (issues.length > 0) return validationFailure("config", issues);

  return {
    ok: true,
    value: {
      projectId: input.projectId,
      configPath,
      projectDirectory,
      sourceRoots: [...roots].map(([id, path]) => ({ id, path })),
      selectedPaths,
      topic: input.topic,
      requestedQuestionCount: input.requestedQuestionCount,
      paths,
      collectionConfig: {
        ...defaults,
        additionalExtensions: input.collectionConfig?.additionalExtensions ?? [],
      },
      server: { host: "127.0.0.1", port: input.server?.port ?? 4317 },
    },
  };
}

/** Reads configuration and resolves paths without accessing selected sources. */
export async function loadProjectConfig(path = "quiz.config.json"): Promise<ValidationResult<ProjectConfig>> {
  const configPath = resolve(path);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(configPath));
  } catch {
    return validationFailure("config", [{ code: "config_unreadable" }]);
  }

  const parsed = parseValidationJson(text, "config");
  if (!parsed.ok) return parsed;
  if (!validateConfig(parsed.value)) {
    return validationFailure("config", (validateConfig.errors ?? []).map((error) => ({
      code: "schema_invalid",
      path: error.keyword === "required"
        ? `${error.instancePath}/${error.params.missingProperty}`
        : error.instancePath,
      keyword: error.keyword,
    })));
  }

  return resolveConfig(parsed.value, configPath);
}
