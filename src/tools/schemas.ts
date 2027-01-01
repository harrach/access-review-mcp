import * as z from "zod/v4";
import { VERDICTS } from "../rules/verdict.js";
import { SEVERITIES } from "../settings/rules/section.js";
import { DATA_NOTICE, LIMITS } from "../settings/texts/limits.js";

export const refSchema = z.string().min(1).max(200);

/** Input of the tools that compare two states. */
export const compareInput = {
  base: refSchema
    .optional()
    .describe("Git branch, tag or commit to compare with, for example origin/main. Default: HEAD."),
  head: refSchema
    .optional()
    .describe(
      "Git branch, tag or commit to review. Default: the files on disk, with changes that are not committed.",
    ),
  exactBase: z
    .boolean()
    .optional()
    .describe(
      "Default false: compare with the commit where the branch started, so that newer work on the base is not mixed in. True: compare with the base commit itself.",
    ),
};

export const stateSchema = z.object({
  name: z.string(),
  commit: z.string().nullable().describe("Full commit id. Null for the files on disk."),
});

export const comparedSchema = z.object({
  base: stateSchema,
  head: stateSchema,
  fromSplit: z.boolean().describe("True when base.commit is the commit where the branch started."),
});

export const countsSchema = z.object({
  critical: z.number(),
  high: z.number(),
  medium: z.number(),
  low: z.number(),
  info: z.number(),
});

export const verdictSchema = z.enum(VERDICTS);
export const severitySchema = z.enum(SEVERITIES);

export const notCheckedSchema = z
  .array(z.object({ type: z.string(), file: z.string() }))
  .describe(
    "Changed files that also decide access, but that this server does not read. Review them by hand.",
  );

/** At the end of every output, so that no tool can forget it. */
export const adviceSchema = {
  limits: z.array(z.string()),
  notice: z.string(),
};

export const ADVICE = { limits: [...LIMITS], notice: DATA_NOTICE };
