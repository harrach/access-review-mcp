import { parseArgs } from "node:util";
import type { Verdict } from "./rules/verdict.js";
import { UserError } from "./source/errors.js";
import { VERSION } from "./version.js";

export const HELP = `access-review-mcp ${VERSION}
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

/** Verdicts that can make the command fail. "go" is not one of them: then it would always fail. */
const FAIL_ON_VERDICTS = ["no-go", "go with fixes"] as const satisfies readonly Verdict[];

type FailOn = (typeof FAIL_ON_VERDICTS)[number];

export interface ReportCommand {
  name: "report";
  /** Undefined means the current folder. */
  project: string | undefined;
  base: string | undefined;
  head: string | undefined;
  exactBase: boolean | undefined;
  failOn: FailOn | undefined;
}

export type Command =
  { name: "help" } | { name: "version" } | { name: "serve"; project: string | undefined } | ReportCommand;

/** Turn the arguments into one command. Wrong arguments are an error. */
export function readCommand(args: readonly string[]): Command {
  const { values } = parseArgs({
    args: [...args],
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
  if (values.help) return { name: "help" };
  if (values.version) return { name: "version" };

  const { project, base, head, "exact-base": exactBase, "fail-on": failOn } = values;
  if (values.report) return { name: "report", project, base, head, exactBase, failOn: checkFailOn(failOn) };
  if ([base, head, exactBase, failOn].some((value) => value !== undefined)) {
    throw new UserError("--base, --head, --exact-base and --fail-on need --report.");
  }
  return { name: "serve", project };
}

function checkFailOn(value: string | undefined): FailOn | undefined {
  const verdict = FAIL_ON_VERDICTS.find((entry) => entry === value);
  if (value !== undefined && verdict === undefined) {
    throw new UserError('--fail-on must be "no-go" or "go with fixes".');
  }
  return verdict;
}

/** The text for an error. Undefined when the error is unexpected, so it needs its details. */
export function errorText(error: unknown): string | undefined {
  if (error instanceof UserError) return error.message;
  const isWrongArgument =
    error instanceof Error && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS");
  return isWrongArgument ? error.message : undefined;
}
