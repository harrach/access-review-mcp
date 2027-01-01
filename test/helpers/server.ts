import { readFileSync } from "node:fs";
import { Client, type ClientOptions } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createExampleRepository } from "../../examples/nonprofit.mjs";
import { LIMITS } from "../../src/settings/texts/limits.js";

export const SERVER = "dist/index.js";
const CHANGE = { base: "main", head: "feature/kitchen-team" };

/** Start the built server as its own process and use every tool, the way an MCP client does. */
export function describeServer(protocol: string, options: ClientOptions): void {
  describe(`the real server, ${protocol}`, () => {
    let example: ReturnType<typeof createExampleRepository>;
    const client = new Client({ name: "test", version: "1.0.0" }, options);
    beforeAll(async () => {
      example = createExampleRepository();
      const args = [SERVER, "--project", example.root];
      await client.connect(new StdioClientTransport({ command: process.execPath, args, stderr: "ignore" }));
    });
    afterAll(async () => {
      await client.close();
      example.remove();
    });

    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      const [first] = result.content;
      return {
        isError: result.isError === true,
        text: first?.type === "text" ? first.text : "",
        data: result.structuredContent as Record<string, unknown> | undefined,
      };
    };

    it("offers exactly three read-only tools", async () => {
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name).sort()).toEqual([
        "explain_access",
        "release_report",
        "review_access_changes",
      ]);
      for (const tool of tools) {
        expect(tool.annotations).toMatchObject({
          readOnlyHint: true,
          destructiveHint: false,
          openWorldHint: false,
        });
        expect(tool.outputSchema).toBeDefined();
      }
    });

    it("review_access_changes", async () => {
      const { data, text, isError } = await call("review_access_changes", CHANGE);
      expect(isError).toBe(false);
      expect(data).toMatchObject({
        verdict: "no-go",
        counts: { critical: 2, high: 3, medium: 1, low: 1, info: 0 },
        findingsNotShown: 0,
        notChecked: [{ type: "Restriction rule" }],
        limits: LIMITS,
      });
      expect(JSON.parse(text)).toEqual(data);
      // Shift_Admin joins the group, but its "view all" is muted there.
      expect(text).not.toContain("Volunteer_Shift__c: view all");
    });

    it("review_access_changes keeps the verdict when the list is filtered", async () => {
      const { data } = await call("review_access_changes", { ...CHANGE, minSeverity: "critical", limit: 1 });
      expect(data).toMatchObject({ verdict: "no-go", counts: { high: 3 }, findingsNotShown: 6 });
      expect(data?.findings).toHaveLength(1);
    });

    it("explain_access", async () => {
      const { data } = await call("explain_access", { name: "Kitchen_Team", ref: "main" });
      expect(data).toMatchObject({
        type: "PermissionSetGroup",
        state: { name: "main" },
        muted: [{ access: "Donation__c: delete", mutedBy: "Kitchen_Team_Muting" }],
        limits: LIMITS,
      });
    });

    it("release_report, exactly as in the README", async () => {
      const { data, text } = await call("release_report", CHANGE);
      expect(data).toMatchObject({ verdict: "no-go", report: text });
      for (const limit of LIMITS) expect(text).toContain(limit);
      const readme = readFileSync("README.md", "utf8").replaceAll("\r\n", "\n");
      const quoted = text.replace(/^/gm, "> ").replace(/^> $/gm, ">");
      expect(readme).toContain(quoted);
    });

    it("answers bad input with an error, and keeps working", async () => {
      expect(await call("release_report", { base: "--help" })).toMatchObject({ isError: true });
      expect(await call("review_access_changes", { base: "no-such-branch" })).toMatchObject({
        isError: true,
      });
      expect(await call("explain_access", { name: "../../etc/passwd" })).toMatchObject({ isError: true });
      expect(await call("explain_access", {})).toMatchObject({ isError: true });
      expect(await call("release_report", CHANGE)).toMatchObject({ isError: false });
    });

    it("gives the same answer twice", async () => {
      const first = await call("review_access_changes", CHANGE);
      expect(await call("review_access_changes", CHANGE)).toEqual(first);
    });
  });
}
