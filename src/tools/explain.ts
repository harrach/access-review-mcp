import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { explain } from "../explain/explain.js";
import { EXPLAIN_TYPES } from "../explain/explanation.js";
import type { Project } from "../project.js";
import { STRENGTHS } from "../rules/permissions.js";
import { answer, READ_ONLY } from "./answer.js";
import { ADVICE, adviceSchema, refSchema, stateSchema } from "./schemas.js";

const inputSchema = z.object({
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
  ref: refSchema.optional().describe("Git branch, tag or commit. Default: the files on disk."),
});

const outputSchema = z.object({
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
      strength: z.enum(STRENGTHS),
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
  ...adviceSchema,
});

type Output = z.output<typeof outputSchema>;

export function registerExplainTool(server: McpServer, project: Project): void {
  server.registerTool(
    "explain_access",
    {
      title: "Explain access",
      description:
        "Say what one permission set, permission set group, muting permission set or profile gives, from the project files: system permissions, objects, fields, code and more. For a group, muted access is taken out and listed separately. Read-only and local.",
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ ref, ...request }) =>
      answer(async () => {
        const { snapshot, state } = await project.at(ref);
        const output: Output = { state, ...(await explain(snapshot, request)), ...ADVICE };
        return { output };
      }),
  );
}
