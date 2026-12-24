import type { CommandLog, CommandOptions } from "./cli.js";

type Options = CommandOptions[keyof CommandOptions] & { json_logs: boolean };

function writeJson(record: object): void {
  process.stderr.write(`${JSON.stringify(record)}\n`);
}

// Internal bridge from the Python CLI. Arguments are already parsed, and stdio stays attached to the caller.
async function run(): Promise<0 | 1> {
  const [name, encoded] = process.argv.slice(2);
  let jsonLogs = false;
  let command: keyof CommandOptions | undefined;
  let code: 0 | 1 = 1;
  const started = performance.now();
  try {
    const options = JSON.parse(encoded ?? "") as Options;
    jsonLogs = options.json_logs === true;
    const [{ commands, runCommand }, { formatValidationErrors }] = await Promise.all([
      import("./cli.js"),
      import("@quiz/core"),
    ]);
    if (!name || !Object.hasOwn(commands, name)) throw new Error("Unknown command");
    command = name as keyof CommandOptions;

    const log: CommandLog = {
      failure({ stage, issues }, level = "error") {
        if (!jsonLogs) {
          process.stderr.write(`${formatValidationErrors({ ok: false, stage, issues })}\n`);
          return;
        }
        for (const issue of issues) {
          const message = formatValidationErrors({ ok: false, stage, issues: [issue] });
          writeJson({ level, stage, code: issue.code, message });
        }
      },
      warning(stage, code, message) {
        if (jsonLogs) writeJson({ level: "warning", stage, code, message });
        else process.stderr.write(`[${stage}] ${message}\n`);
      },
    };
    code = await runCommand(command, options, log);
  } catch {
    const message = "The command could not finish. Check that dependencies are installed and the workspaces are built.";
    if (jsonLogs) writeJson({ level: "error", stage: "cli", code: "internal_error", message });
    else process.stderr.write(`[cli] internal_error — ${message}\n`);
  }
  if (jsonLogs && command) {
    writeJson({ level: code === 0 ? "info" : "error", event: "command_finished", command,
      exitCode: code, durationMs: Math.round(performance.now() - started) });
  }
  return code;
}

process.exitCode = await run();
