import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { ComparedStates, Project } from "../project.js";
import { type Review, review } from "../review/review.js";
import { RULE_IDS } from "../rules/catalog.js";
import { SEVERITIES, type Severity } from "../settings/rules/section.js";
import { answer, READ_ONLY } from "./answer.js";
import {
  ADVICE,
  adviceSchema,
  comparedSchema,
  compareInput,
  countsSchema,
  notCheckedSchema,
  severitySchema,
  verdictSchema,
} from "./schemas.js";

const DEFAULT_LIMIT = 100;

const inputSchema = z.object({
  ...compareInput,
  minSeverity: severitySchema
    .optional()
    .describe(
      "Show only findings of this severity or higher. The verdict and the counts always use all findings.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe(`How many findings to show, most severe first. Default: ${DEFAULT_LIMIT}.`),
});

const findingSchema = z.object({
  rule: z.enum(RULE_IDS),
  severity: severitySchema,
  file: z.string(),
  line: z.number().nullable().describe("Null when the change is something that was removed."),
  grantedBy: z.object({ type: z.string(), name: z.string() }).describe("What gives the access."),
  access: z.array(z.string()).describe("The new access."),
  accessCount: z.number().describe("Number of entries in access before it was shortened."),
  alsoThrough: z.array(z.string()).describe("Permission set groups that now give the same access."),
  reason: z.string(),
  fix: z.string(),
});

const outputSchema = z.object({
  verdict: verdictSchema,
  compared: comparedSchema,
  changedFiles: z.number(),
  counts: countsSchema,
  findings: z.array(findingSchema),
  findingsNotShown: z.number(),
  removedAccess: z.number().describe("Number of rights that are clearly taken away. They are not findings."),
  notChecked: notCheckedSchema,
  notes: z.array(z.string()),
  ...adviceSchema,
});

type Output = z.output<typeof outputSchema>;

interface ListOptions {
  minSeverity: Severity | undefined;
  limit: number | undefined;
}

export function registerReviewTool(server: McpServer, project: Project): void {
  server.registerTool(
    "review_access_changes",
    {
      title: "Review access changes",
      description:
        "Compare two Git states of the Salesforce project and list who gains access to what: permission sets, groups, muting, profiles, sharing rules, default access and Apex sharing. Each finding has a severity, file, line, reason and fix. Read-only and local.",
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ base, head, exactBase, minSeverity, limit }) =>
      answer(async () => {
        const { before, after, compared } = await project.compare(base, head, exactBase);
        return { output: outputOf(compared, await review(before, after), { minSeverity, limit }) };
      }),
  );
}

/** The options shorten only the list of findings, never the verdict or the counts. */
function outputOf(
  compared: ComparedStates,
  review: Review,
  { minSeverity = "info", limit = DEFAULT_LIMIT }: ListOptions,
): Output {
  const lowest = SEVERITIES.indexOf(minSeverity);
  const findings = review.findings
    .filter(({ severity }) => SEVERITIES.indexOf(severity) <= lowest)
    .slice(0, limit);
  return {
    verdict: review.verdict,
    compared,
    changedFiles: review.changedFiles,
    counts: review.counts,
    findings,
    findingsNotShown: review.findings.length - findings.length,
    removedAccess: review.removedAccess,
    notChecked: review.notChecked,
    notes: review.notes,
    ...ADVICE,
  };
}
