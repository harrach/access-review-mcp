import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { Project } from "../project.js";
import { releaseReport } from "../report/markdown.js";
import { review } from "../review/review.js";
import { answer, READ_ONLY } from "./answer.js";
import {
  ADVICE,
  adviceSchema,
  comparedSchema,
  compareInput,
  countsSchema,
  notCheckedSchema,
  verdictSchema,
} from "./schemas.js";

const inputSchema = z.object(compareInput);

const outputSchema = z.object({
  verdict: verdictSchema,
  compared: comparedSchema,
  counts: countsSchema,
  notChecked: notCheckedSchema,
  report: z.string().describe("The report in Markdown."),
  ...adviceSchema,
});

type Output = z.output<typeof outputSchema>;

export function registerReportTool(server: McpServer, project: Project): void {
  server.registerTool(
    "release_report",
    {
      title: "Release report",
      description:
        "Write a short Markdown report about the access changes between two Git states, with a verdict: go, go with fixes, or no-go. Read-only and local.",
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ base, head, exactBase }) =>
      answer(async () => {
        const { before, after, compared } = await project.compare(base, head, exactBase);
        const result = await review(before, after);
        const { verdict, counts, notChecked } = result;
        const report = releaseReport(compared, result);
        const output: Output = { verdict, compared, counts, notChecked, report, ...ADVICE };
        return { output, text: report };
      }),
  );
}
