import * as z from "zod/v4";
import type { Comparison } from "../project.js";
import { DATA_NOTICE, LIMITS } from "../report/limits.js";
import { releaseReport } from "../report/markdown.js";
import type { Review } from "../review.js";
import {
  comparedOf,
  comparedSchema,
  compareInput,
  countsSchema,
  notCheckedSchema,
  verdictSchema,
} from "./shared.js";

export const reportInput = z.object(compareInput);

export const reportOutput = z.object({
  verdict: verdictSchema,
  compared: comparedSchema,
  counts: countsSchema,
  notChecked: notCheckedSchema,
  report: z.string().describe("The report in Markdown."),
  limits: z.array(z.string()),
  notice: z.string(),
});

export type ReportOutput = z.output<typeof reportOutput>;

export function reportResult(comparison: Comparison, review: Review): ReportOutput {
  return {
    verdict: review.verdict,
    compared: comparedOf(comparison),
    counts: review.counts,
    notChecked: review.notChecked,
    report: releaseReport(comparison, review),
    limits: [...LIMITS],
    notice: DATA_NOTICE,
  };
}
