#!/usr/bin/env node
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { Project } from "./project.js";
import { releaseReport } from "./report/markdown.js";
import { review } from "./review.js";
import { createServer } from "./server.js";
import { UserError } from "./source/errors.js";
import { VERSION } from "./version.js";

const HELP = `access-review-mcp ${VERSION}
Examines access changes in a Salesforce project.

Usage:
  access-review-mcp [--project <folder>]
      Start the MCP server. An MCP client does this. It uses stdin and stdout to communicate with the server.
  access-review-mcp --report [--base <ref>] [--head <ref>] [--exact-base] [--fail-on <verdict>] [--project <folder>]
      Write the release report to stdout, then stop. Use this command in CI.

  --project <folder>   Salesforce project to examine. It must be in a Git repository. Default: the current folder.
  --base <ref>         Branch, tag or commit to compare with. Default: HEAD.
  --head <ref>         Branch, tag or commit to examine. Default: the files on disk.
  --exact-base         Compare with the base itself, not with the commit where the branch started.
  --fail-on <verdict>  Exit with code 2 for this verdict or a worse verdict. Use "no-go" or "go with fixes".
  --version            Show the version.
  --help               Show this help.

Exit codes of --report:
  0  The command wrote the report.
  1  The review failed. There is no report.
  2  The command wrote the report. The verdict is equal to the --fail-on value, or worse.`;

const FAIL_ON: Readonly<Record<string, readonly string[]>> = {
  "no-go": ["no-go"],
  "go with fixes": ["no-go", "go with fixes"],
};

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      project: { type: "string" },
      report: { type: "boolean" },
      base: { type: "string" },
      head: { type: "string" },
      "exact-base": { type: "boolean" },
      "fail-on": { type: "string" },
      version: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return console.error(HELP);
  if (values.version) return console.error(VERSION);

  const { base, head, "exact-base": exactBase, "fail-on": failOn } = values;
  if (!values.report && [base, head, exactBase, failOn].some((value) => value !== undefined)) {
    throw new UserError("--base, --head, --exact-base and --fail-on need --report.");
  }
  if (failOn !== undefined && !Object.hasOwn(FAIL_ON, failOn)) {
    throw new UserError('--fail-on must be "no-go" or "go with fixes".');
  }

  const project = await Project.open(values.project ?? process.cwd());
  if (values.report) {
    const comparison = await project.compare(base, head, exactBase);
    const result = await review(comparison.before, comparison.after);
    process.stdout.write(`${releaseReport(comparison, result)}\n`);
    if (failOn !== undefined && FAIL_ON[failOn]?.includes(result.verdict)) process.exitCode = 2;
    return;
  }

  // From here on, stdout belongs to the protocol, so everything for people goes to stderr.
  const handle = serveStdio(() => createServer(project));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => void handle.close().finally(() => process.exit(0)));
  }
  console.error(`access-review-mcp ${VERSION} is ready.`);
}

main().catch((error: unknown) => {
  const isUsage = (error as NodeJS.ErrnoException | undefined)?.code?.startsWith("ERR_PARSE_ARGS");
  console.error(error instanceof UserError || isUsage ? (error as Error).message : error);
  process.exitCode = 1;
});
