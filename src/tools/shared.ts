import * as z from "zod/v4";
import type { Comparison } from "../project.js";
import { VERDICTS } from "../report/verdict.js";
import { SEVERITIES } from "../rules/catalog.js";
import { UserError } from "../source/errors.js";

const ref = z.string().min(1).max(200);

export const compareInput = {
  base: ref
    .optional()
    .describe("Git branch, tag or commit to compare with, for example origin/main. Default: HEAD."),
  head: ref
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

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export function comparedOf({ base, head, fromSplit }: Comparison): z.output<typeof comparedSchema> {
  return { base, head, fromSplit };
}

export interface ToolFailure {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError: true;
}

/** Errors that we wrote are shown. All others can contain paths or file text, so they go to the log only. */
export function failure(error: unknown): ToolFailure {
  const isOurs = error instanceof UserError;
  if (!isOurs) console.error("Unexpected error:", error);
  const text = isOurs
    ? error.message
    : "The review failed because of an unexpected error. See the log of the server.";
  return { content: [{ type: "text", text }], isError: true };
}
