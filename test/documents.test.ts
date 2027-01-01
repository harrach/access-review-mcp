import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULE_IDS, RULES } from "../src/rules/catalog.js";
import { LIMITS } from "../src/settings/texts/limits.js";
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
  it("the example for GitHub uses the same pinned actions as our own checks", () => {
    const actions = (file: string) => new Set(readFileSync(file, "utf8").match(/uses: \S+ # \S+/g));
    const example = actions("examples/github-actions.yml");
    expect(example.size).toBe(2);
    expect(actions(".github/workflows/ci.yml")).toEqual(example);
  });
  it("the version is the same everywhere", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).version).toBe(VERSION);
    expect(new Set(readme.match(/access-review-mcp@\d+\.\d+\.\d+/g))).toEqual(
      new Set([`access-review-mcp@${VERSION}`]),
    );
  });
});
