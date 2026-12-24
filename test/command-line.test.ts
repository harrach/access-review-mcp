import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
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
  ])("%j writes to stderr only", async (args, code, text) => {
    const result = await start(...args);
    expect(result).toMatchObject({ code, stdout: "" });
    expect(result.stderr).toContain(text);
  });
});
