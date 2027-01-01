#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { errorText, HELP, type ReportCommand, readCommand } from "./command-line.js";
import { Project } from "./project.js";
import { releaseReport } from "./report/markdown.js";
import { review } from "./review/review.js";
import { isSameOrWorse } from "./rules/verdict.js";
import { createServer } from "./server.js";
import { VERSION } from "./version.js";

const EXIT_FAILED = 1;
const EXIT_VERDICT = 2;

/** Only the report goes to stdout. All other text for people goes to stderr. */
async function main(): Promise<void> {
  const command = readCommand(process.argv.slice(2));
  switch (command.name) {
    case "help":
      return console.error(HELP);
    case "version":
      return console.error(VERSION);
    case "report":
      return writeReport(command);
    case "serve":
      return serve(await openProject(command.project));
  }
}

function openProject(folder = process.cwd()): Promise<Project> {
  return Project.open(folder);
}

async function writeReport({ project: folder, base, head, exactBase, failOn }: ReportCommand): Promise<void> {
  const project = await openProject(folder);
  const { before, after, compared } = await project.compare(base, head, exactBase);
  const result = await review(before, after);
  process.stdout.write(`${releaseReport(compared, result)}\n`);
  if (failOn !== undefined && isSameOrWorse(result.verdict, failOn)) process.exitCode = EXIT_VERDICT;
}

/** From here on, stdout belongs to the protocol. */
function serve(project: Project): void {
  const handle = serveStdio(() => createServer(project));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => void handle.close().finally(() => process.exit(0)));
  }
  console.error(`access-review-mcp ${VERSION} is ready.`);
}

main().catch((error: unknown) => {
  console.error(errorText(error) ?? error);
  process.exitCode = EXIT_FAILED;
});
