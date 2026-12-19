import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const tsc = join(dirname(require.resolve("typescript/package.json")), "bin", "tsc");
const fixture = fileURLToPath(new URL("./fixtures/typecheck/tsconfig.json", import.meta.url));

test("the shared TypeScript configuration rejects an invalid fixture", async () => {
  await expect(
    run(process.execPath, [tsc, "-p", fixture, "--pretty", "false"]),
  ).rejects.toMatchObject({
    code: 2,
    stdout: expect.stringMatching(/invalid\.ts\(1,\d+\): error TS2322:/),
  });
});
