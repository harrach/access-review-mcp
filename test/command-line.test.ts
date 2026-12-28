import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createExampleRepository } from "../examples/nonprofit.mjs";
import { VERSION } from "../src/version.js";
import { SERVER } from "./helpers/server.js";

function start(...args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SERVER, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

describe("the command line", () => {
  it.each([
    [["--version"], 0, VERSION],
    [["--help"], 0, "Usage:"],
    [["--project", "no/such/folder"], 1, "does not exist"],
    [["--wrong"], 1, "Unknown option"],
    [["--base", "main"], 1, "need --report"],
    [["--fail-on", "no-go"], 1, "need --report"],
    [["--report", "--fail-on", "go"], 1, "--fail-on must be"],
    [["--report", "--fail-on", "constructor"], 1, "--fail-on must be"],
  ])("%j writes to stderr only", async (args, code, text) => {
    const result = await start(...args);
    expect(result).toMatchObject({ code, stdout: "" });
    expect(result.stderr).toContain(text);
  });
});

describe("--report", () => {
  let example: ReturnType<typeof createExampleRepository>;
  beforeAll(() => {
    example = createExampleRepository();
  });
  afterAll(() => example.remove());
  const report = (...args: string[]) => start("--report", "--project", example.root, ...args);
  const CHANGE = ["--base", "main", "--head", "feature/kitchen-team"];

  it("writes the same report as in the README, and nothing else", async () => {
    const { code, stdout, stderr } = await report(...CHANGE);
    expect({ code, stderr }).toEqual({ code: 0, stderr: "" });
    const quoted = stdout
      .trimEnd()
      .split("\n")
      .map((line) => (line ? `> ${line}` : ">"))
      .join("\n");
    expect(readFileSync("README.md", "utf8").replaceAll("\r\n", "\n")).toContain(quoted);
  });

  it.each([
    ["no-go", CHANGE, 2],
    ["go with fixes", CHANGE, 2],
    ["no-go", ["--base", "main", "--head", "main"], 0],
    ["go with fixes", ["--base", "main", "--head", "main"], 0],
  ])("--fail-on %j with %j", async (verdict, change, code) => {
    const result = await report(...change, "--fail-on", verdict);
    expect(result.code).toBe(code);
    expect(result.stdout).toMatch(/^# Access review: /);
  });

  it("fails with code 1 and no report when Git does not know the ref", async () => {
    const result = await report("--base", "no-such-branch", "--fail-on", "no-go");
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain("Git does not know");
  });
});
