#!/usr/bin/env node
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { Project } from "./project.js";
import { createServer } from "./server.js";
import { UserError } from "./source/errors.js";
import { VERSION } from "./version.js";

const HELP = `access-review-mcp ${VERSION}
Reviews access changes in a Salesforce project. An MCP client starts it and talks to it on stdin and stdout.

Usage: access-review-mcp [--project <folder>]

  --project <folder>  Salesforce project to review. It must be in a Git repository. Default: the current folder.
  --version           Show the version.
  --help              Show this help.`;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { project: { type: "string" }, version: { type: "boolean" }, help: { type: "boolean" } },
  });
  // stdout belongs to the protocol, so everything for people goes to stderr.
  if (values.help) return console.error(HELP);
  if (values.version) return console.error(VERSION);

  const project = await Project.open(values.project ?? process.cwd());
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
