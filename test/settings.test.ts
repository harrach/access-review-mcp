import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nameKey } from "../src/metadata/names.js";
import { RULES } from "../src/rules/catalog.js";
import { SENSITIVE_WORDS } from "../src/settings/rules/fields.js";
import type { Section } from "../src/settings/rules/section.js";
import { CRITICAL_PERMISSIONS, HIGH_PERMISSIONS } from "../src/settings/rules/system-permissions.js";
import { NAMES } from "../src/settings/texts/names.js";
import { REPORT } from "../src/settings/texts/report.js";
import { fill } from "../src/text/fill.js";
import { cleanAccess } from "../src/text/sanitize.js";

const SETTINGS = new URL("../src/settings/rules/", import.meta.url);

function isSection(value: unknown): value is Section {
  return typeof value === "object" && value !== null && "rules" in value && "messages" in value;
}

async function sections(): Promise<Section[]> {
  const files = readdirSync(SETTINGS).filter((file) => file !== "section.ts");
  const modules = await Promise.all(files.map((file) => import(new URL(file, SETTINGS).href)));
  const found = modules.map((module) => Object.values(module).filter(isSection));
  for (const [index, { length }] of found.entries()) expect(length, files[index]).toBe(1);
  return found.flat();
}

describe("the rule settings", () => {
  it("the catalog contains the rules of every file, and no rule is in two files", async () => {
    const ids = (await sections()).flatMap(({ rules }) => Object.keys(rules));
    expect(ids.toSorted()).toEqual(Object.keys(RULES).toSorted());
  });
  it("no text is empty", async () => {
    for (const { rules, messages } of await sections()) {
      const texts = [...Object.values(rules).flatMap(Object.values), ...Object.values(messages)];
      for (const text of texts) expect(text.trim()).not.toBe("");
    }
  });
  it("every permission is in only one list", () => {
    const names = [...Object.keys(CRITICAL_PERMISSIONS), ...HIGH_PERMISSIONS].map(nameKey);
    expect(new Set(names).size).toBe(names.length);
  });
  it("the sensitive words are written in the form that the comparison needs", () => {
    for (const word of SENSITIVE_WORDS) expect(word).toMatch(/^[a-z0-9]+( [a-z0-9]+)*$/);
  });
});

describe("the texts", () => {
  it("a number comes after a colon, so no other word depends on it", async () => {
    const messages = (await sections()).flatMap((section) => Object.values(section.messages));
    const withNumber = [...messages, ...Object.values(REPORT)].filter(
      (text) => typeof text === "string" && /\{(count|low|info)\}/.test(text),
    );
    expect(withNumber.length).toBeGreaterThan(0);
    for (const text of withNumber) expect(text).toMatch(/^[^{]*(\{access\}[^{]*)?: \{(count|low)\}/);
  });
  it("the names of kinds, rights and types stay as they are when the output is cleaned", () => {
    const { accessKinds, rights, componentTypes } = NAMES;
    const names = [accessKinds, rights, componentTypes].flatMap((group) => Object.values<string>(group));
    for (const name of names) expect(cleanAccess(name)).toBe(name);
  });
  it("the texts about access stay as they are when the output is cleaned", async () => {
    const messages = (await sections()).flatMap((section) => Object.entries(section.messages));
    const aboutAccess = messages.filter(([key]) => /^access|^accountAccess$/.test(key));
    expect(aboutAccess.length).toBeGreaterThan(0);
    for (const [, text] of aboutAccess) expect(cleanAccess(text)).toBe(text);
  });
});

describe("a text with placeholders", () => {
  it("gets its values", () => {
    expect(fill("From {from} to {to}, not {from}.", { from: "Read", to: "Edit" })).toBe(
      "From Read to Edit, not Read.",
    );
  });
  it("does not change a value that looks like a placeholder or a pattern", () => {
    expect(fill("{from} to {to}", { from: "{to}", to: "$&$1" })).toBe("{to} to $&$1");
  });
  it("needs a value for each placeholder", () => {
    // @ts-expect-error: the value for "to" is missing.
    expect(fill("{from} to {to}", { from: "Read" })).toBe("Read to {to}");
    // @ts-expect-error: the same with a name that JavaScript itself uses.
    expect(fill("{constructor}", {})).toBe("{constructor}");
  });
});
