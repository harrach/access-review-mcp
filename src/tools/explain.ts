import * as z from "zod/v4";
import { EXPLAIN_TYPES, type Explanation } from "../explain.js";
import type { State } from "../project.js";
import { DATA_NOTICE, LIMITS } from "../report/limits.js";
import { stateSchema } from "./shared.js";

export const explainInput = z.object({
  name: z
    .string()
    .min(1)
    .max(200)
    .describe(
      "API name of the permission set, group or profile: the file name without its ending, for example Donor_Care.",
    ),
  type: z.enum(EXPLAIN_TYPES).optional().describe("Needed only when two components have the same name."),
  object: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "API name of one object, for example Contact. Then the answer lists every field of this object.",
    ),
  ref: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("Git branch, tag or commit. Default: the files on disk."),
});

export const explainOutput = z.object({
  state: stateSchema,
  type: z.enum(EXPLAIN_TYPES),
  name: z.string(),
  files: z.array(z.string()),
  license: z.string().nullable(),
  isGuest: z.boolean().describe("True when the license is for guest users, who are not logged in."),
  sessionBased: z.boolean().describe("True when users must activate the access in their session."),
  systemPermissions: z.array(
    z.object({
      name: z.string(),
      strength: z.enum(["critical", "high", "normal"]),
      meaning: z.string().nullable(),
      from: z.array(z.string()),
    }),
  ),
  objects: z.array(
    z.object({
      object: z.string(),
      rights: z.array(z.string()),
      fieldsRead: z.number(),
      fieldsEdit: z.number(),
      sensitiveFields: z.array(z.string()),
      from: z.array(z.string()).describe("For groups: the permission sets that give this access."),
    }),
  ),
  fields: z
    .array(z.object({ field: z.string(), right: z.enum(["read", "edit"]), sensitive: z.boolean() }))
    .describe('Filled only when "object" is set.'),
  otherAccess: z
    .array(z.string())
    .describe("Apex classes, pages, flows, custom permissions, credentials, agents and similar."),
  includes: z.array(z.string()).describe("For groups: the permission sets in the group."),
  inGroups: z.array(z.string()).describe("For permission sets: the groups that include it."),
  muted: z
    .array(z.object({ access: z.string(), mutedBy: z.string() }))
    .describe("For groups: access that muting takes away. It is not part of the other lists."),
  notShown: z.number().describe("Entries that were left out because the list is too long."),
  notes: z.array(z.string()),
  limits: z.array(z.string()),
  notice: z.string(),
});

export type ExplainOutput = z.output<typeof explainOutput>;

export function explainResult(state: State, explanation: Explanation): ExplainOutput {
  return { state, ...explanation, limits: [...LIMITS], notice: DATA_NOTICE };
}
