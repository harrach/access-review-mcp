import { readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Files } from "./helpers/memory.js";
import {
  classAccess,
  classMeta,
  criteriaRule,
  customField,
  customObject,
  el,
  fieldPermission,
  GUEST,
  group,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  profile,
  sharingRules,
  userPermission,
} from "./helpers/salesforce.js";

/**
 * Nobody can translate a text that is in the code. So this test replaces every letter of every text
 * in the settings, and then looks for words that still have normal letters. The names in the test
 * project have only capital letters, so they are not mistaken for a text.
 */

const SETTINGS = new URL("../src/settings/", import.meta.url);

/** Values from Salesforce, and names that are the same in every language. */
const NOT_TRANSLATED = new Set([
  "ModifyAllData",
  "Private",
  "ReadWrite",
  "Read",
  "Edit",
  "role",
  "access-review",
]);

const BASE: Files = {
  [path.object("OBJ")]: customObject("Private", "Private"),
  [path.sharing("OBJ")]: sharingRules(criteriaRule("RULE", "Read", "<role>ROLE</role>")),
  [path.permissionSet("MUTED")]: permissionSet(),
  [path.permissionSet("SESSION")]: permissionSet(classAccess("CLS"), el("hasActivationRequired", "true")),
  [path.group("TEAM")]: group(["MUTED"], ["MUTING"]),
  [path.muting("MUTING")]: mutingSet(classAccess("CLS")),
};

const HEAD: Files = {
  [path.object("OBJ")]: customObject("ReadWrite", "ReadWrite"),
  [path.field("OBJ", "SSN")]: customField("SSN"),
  [path.sharing("OBJ")]: sharingRules(criteriaRule("RULE", "Edit", "<role>ROLE</role>")),
  [path.permissionSet("MUTED")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SESSION")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SET")]: permissionSet(
    userPermission("ModifyAllData"),
    classAccess("CLS"),
    objectPermission("OBJ", "rcedVMF"),
    fieldPermission("OBJ.SSN", "edit"),
    "<dataspaceScopes><dataspaceScope>SPACE</dataspaceScope><objectAccessLevel>ALL_IN_DATASPACE</objectAccessLevel></dataspaceScopes>",
  ),
  [path.permissionSet("BROKEN")]: "<PermissionSet>",
  [path.group("TEAM")]: group(["MUTED", "GHOST"], ["MUTING", "LOST"]),
  [path.muting("MUTING")]: mutingSet(classAccess("CLS")),
  [path.profile("SITE")]: profile(GUEST, objectPermission("OBJ", "rc"), fieldPermission("OBJ.SSN", "read")),
  [path.apex("CLS")]: "public class CLS {}",
  [path.apexMeta("CLS")]: classMeta("60.0"),
  ".access-review.json": "{}",
  "destructiveChanges.xml": "<Package/>",
};

/** Keep placeholders and replace all other letters. */
function disguise(text: string): string {
  return text.replace(/\{\w+\}|[a-z]/gi, (found) => (found.length > 1 ? found : "ж"));
}

/** Lists of Salesforce names and the severities are not texts. */
function disguiseTexts(container: unknown): void {
  if (typeof container !== "object" || container === null) return;
  const entries = container as Record<string, unknown>;
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value !== "string") disguiseTexts(value);
    else if (key !== "severity") entries[key] = disguise(value);
  }
}

beforeAll(async () => {
  for (const folder of ["rules", "texts"]) {
    for (const file of readdirSync(new URL(`${folder}/`, SETTINGS))) {
      const module = await import(new URL(`${folder}/${file}`, SETTINGS).href);
      const containers = Object.values(module).filter((value) => folder === "texts" || !Array.isArray(value));
      containers.forEach(disguiseTexts);
    }
  }
});

/** Words with normal small letters, without the paths and values of the project. */
function wordsLeft(text: string): string[] {
  const files = Object.keys(HEAD).flatMap((file) => [file, file.split("/").at(-1) ?? file]);
  const paths = files.toSorted((a, b) => b.length - a.length);
  const withoutPaths = paths.reduce((rest, file) => rest.replaceAll(file, ""), text);
  const words = withoutPaths.match(/[A-Za-z][\w-]*/g) ?? [];
  return [...new Set(words)].filter((word) => /[a-z]/.test(word) && !NOT_TRANSLATED.has(word));
}

describe("every text in the output comes from the settings", () => {
  it("the findings, the notes and the report", async () => {
    const { reviewFiles } = await import("./helpers/review.js");
    const { releaseReport } = await import("../src/report/markdown.js");
    const result = await reviewFiles(BASE, HEAD);
    const texts = [
      ...result.findings.flatMap(({ access, reason, fix }) => [...access, reason, fix]),
      ...result.notes,
      ...result.notChecked.map(({ type }) => type),
    ];
    const state = { name: "REF", commit: null };
    const report = releaseReport({ base: state, head: state, fromSplit: true }, result);

    expect(new Set(result.findings.map(({ rule }) => rule.slice(0, 3)))).toEqual(
      new Set(["SYS", "OBJ", "FLD", "ACC", "GST", "MUT", "SES", "OWD", "SHR", "APX", "CHK"]),
    );
    expect(texts.flatMap(wordsLeft)).toEqual([]);
    expect(wordsLeft(report)).toEqual([]);
    expect(report).toContain("жжж");
  });

  it("the notes of an explanation", async () => {
    const { explain } = await import("../src/explain/explain.js");
    const { MemorySnapshot } = await import("./helpers/memory.js");
    for (const name of ["SET", "TEAM", "SITE", "MUTING"]) {
      const { notes, otherAccess, systemPermissions } = await explain(new MemorySnapshot(HEAD), { name });
      const texts = [...notes, ...otherAccess, ...systemPermissions.map(({ meaning }) => meaning ?? "")];
      expect(texts.length, name).toBeGreaterThan(0);
      expect(texts.flatMap(wordsLeft), name).toEqual([]);
    }
  });
});
