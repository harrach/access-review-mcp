import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIMITS } from "../src/report/limits.js";
import { RULE_IDS, RULES } from "../src/rules/catalog.js";
import { VERSION } from "../src/version.js";

describe("the documents", () => {
  const readme = readFileSync("README.md", "utf8");
  it("the README lists every rule with its severity", () => {
    for (const id of RULE_IDS)
      expect(readme).toContain(`| ${id} | ${RULES[id].severity} | ${RULES[id].finds} |`);
  });
  it("the README lists all limits", () => {
    for (const limit of LIMITS) expect(readme).toContain(limit);
  });
  it("the version is the same everywhere", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).version).toBe(VERSION);
  });
});
