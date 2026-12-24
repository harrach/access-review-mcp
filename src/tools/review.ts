import * as z from "zod/v4";
import type { Comparison } from "../project.js";
import { DATA_NOTICE, LIMITS } from "../report/limits.js";
import type { Review } from "../review.js";
import { RULE_IDS, SEVERITIES, type Severity } from "../rules/catalog.js";
import {
  comparedOf,
  comparedSchema,
  compareInput,
  countsSchema,
  notCheckedSchema,
  severitySchema,
  verdictSchema,
} from "./shared.js";

const DEFAULT_LIMIT = 100;

export const reviewInput = z.object({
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

export const reviewOutput = z.object({
  verdict: verdictSchema,
  compared: comparedSchema,
  changedFiles: z.number(),
  counts: countsSchema,
  findings: z.array(findingSchema),
  findingsNotShown: z.number(),
  removedAccess: z.number().describe("Number of rights that are clearly taken away. They are not findings."),
  notChecked: notCheckedSchema,
  notes: z.array(z.string()),
  limits: z.array(z.string()),
  notice: z.string(),
});

export type ReviewOutput = z.output<typeof reviewOutput>;

export function reviewResult(
  comparison: Comparison,
  review: Review,
  options: { minSeverity?: Severity | undefined; limit?: number | undefined },
): ReviewOutput {
  const lowest = SEVERITIES.indexOf(options.minSeverity ?? "info");
  const shown = review.findings
    .filter((finding) => SEVERITIES.indexOf(finding.severity) <= lowest)
    .slice(0, options.limit ?? DEFAULT_LIMIT);
  return {
    verdict: review.verdict,
    compared: comparedOf(comparison),
    changedFiles: review.changedFiles,
    counts: review.counts,
    findings: shown,
    findingsNotShown: review.findings.length - shown.length,
    removedAccess: review.removedAccess,
    notChecked: review.notChecked,
    notes: review.notes,
    limits: [...LIMITS],
    notice: DATA_NOTICE,
  };
}
