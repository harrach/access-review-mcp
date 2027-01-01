import { readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Section } from "../src/settings/rules/section.js";
import type { Files } from "./helpers/memory.js";
import {
  classAccess,
  classMeta,
  criteriaRule,
  criterion,
  customField,
  customObject,
  el,
  fieldPermission,
  GUEST,
  group,
  INTERNAL,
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
 *
 * Each text also gets its own number. With it, the test finds rules and messages that the small
 * project does not use. If you add one, add a case for it to BASE and HEAD.
 */

const SETTINGS = new URL("../src/settings/", import.meta.url);

/** Values from Salesforce, and names that are the same in every language. */
const NOT_TRANSLATED = new Set([
  "ModifyAllData",
  "DataExport",
  "RunReports",
  "Private",
  "ReadWrite",
  "Read",
  "Edit",
  "None",
  "ControlledByParent",
  "Case",
  "role",
  "roleAndSubordinates",
  "allInternalUsers",
  "guestUser",
  "includeRecordsOwnedByAll",
  "access-review",
]);

const SETTINGS_FILE = ".access-review.json";
const ROLE = el("role", "ROLE");

/** One rule with almost every change that a sharing rule can have. */
const SHARED_BEFORE = criteriaRule(
  "RULE",
  "Read",
  ROLE,
  el("sharedFrom", el("role", "ONE")),
  criterion("KEPT", "1"),
  criterion("GONE", "1"),
);
const SHARED_AFTER = criteriaRule(
  "RULE",
  "Edit",
  `${ROLE}${el("roleAndSubordinates", "BOSS")}`,
  el("sharedFrom", el("role", "TWO")),
  criterion("KEPT", "1"),
  el("includeRecordsOwnedByAll", "true"),
  el("accountSettings", el("caseAccessLevel", "Read")),
);

const BASE: Files = {
  [SETTINGS_FILE]: '{ "sensitiveFields": ["OBJ.LISTED"] }',
  [path.object("OBJ")]: customObject("Private", "Private"),
  [path.object("NEW")]: customObject(),
  [path.object("ODD")]: customObject("Private", "Private"),
  [path.sharing("OBJ")]: sharingRules(
    SHARED_BEFORE,
    criteriaRule("FILTER", "Read", ROLE, criterion("KEPT", "1")),
  ),
  [path.permissionSet("MUTED")]: permissionSet(),
  [path.permissionSet("SAME")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SESSION")]: permissionSet(classAccess("CLS"), el("hasActivationRequired", "true")),
  [path.permissionSet("BROKEN")]: "<PermissionSet>",
  [path.group("TEAM")]: group(["MUTED"], ["MUTING"]),
  [path.group("UNMUTED")]: group(["SAME", "ABSENT"], ["MUTING"]),
  [path.group("JOINED")]: group([]),
  [path.muting("MUTING")]: mutingSet(classAccess("CLS")),
  [path.profile("STAFF")]: profile(INTERNAL, classAccess("CLS")),
  [path.apex("OPENED")]: "public with sharing class OPENED {}",
  [path.apex("REMOVED")]: "public with sharing class REMOVED {}",
  [path.apex("LOWERED")]: "public class LOWERED {}",
  [path.apexMeta("LOWERED")]: classMeta("67.0"),
};

const HEAD: Files = {
  [SETTINGS_FILE]: "{}",
  [path.object("OBJ")]: customObject("ReadWrite", "ReadWrite"),
  [path.object("NEW")]: customObject("Read"),
  [path.object("ODD")]: customObject("ControlledByParent"),
  [path.field("OBJ", "SSN")]: customField("SSN"),
  [path.field("OBJ", "SECRET")]: customField("SECRET", el("securityClassification", "Confidential")),
  [path.sharing("OBJ")]: sharingRules(
    SHARED_AFTER,
    criteriaRule("FILTER", "Read", ROLE, criterion("OTHER", "1")),
    criteriaRule("PUBLIC", "Read", el("guestUser", "SITE")),
    criteriaRule("EVERYONE", "Read", el("allInternalUsers")),
    criteriaRule("NOBODY", "Read", ""),
  ),
  [path.permissionSet("MUTED")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SAME")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SESSION")]: permissionSet(classAccess("CLS")),
  [path.permissionSet("SET")]: permissionSet(
    userPermission("ModifyAllData"),
    userPermission("DataExport"),
    userPermission("RunReports"),
    classAccess("CLS"),
    objectPermission("OBJ", "rcedVMF"),
    fieldPermission("OBJ.SSN", "edit"),
    fieldPermission("OBJ.SECRET", "read"),
    fieldPermission("OBJ.LISTED", "read"),
    fieldPermission("OBJ.COLOR", "read"),
    "<dataspaceScopes><dataspaceScope>SPACE</dataspaceScope><objectAccessLevel>ALL_IN_DATASPACE</objectAccessLevel></dataspaceScopes>",
  ),
  // ModifyAllData in SET includes these rights, so there they are not in their own findings.
  [path.permissionSet("OBJECTS")]: permissionSet(objectPermission("OBJ", "rced")),
  [path.permissionSet("BROKEN")]: "<PermissionSet>",
  [path.group("TEAM")]: group(["MUTED", "GHOST"], ["MUTING", "LOST"]),
  [path.group("UNMUTED")]: group(["SAME", "ABSENT"]),
  [path.group("JOINED")]: group(["SAME"]),
  [path.group("FRESH")]: group(["SAME"]),
  [path.muting("MUTING")]: mutingSet(classAccess("CLS")),
  [path.profile("SITE")]: profile(
    GUEST,
    objectPermission("OBJ", "rc"),
    fieldPermission("OBJ.SSN", "read"),
    fieldPermission("OBJ.COLOR", "read"),
  ),
  [path.profile("STAFF")]: profile(INTERNAL),
  [path.apex("CLS")]: "public class CLS {}",
  [path.apexMeta("CLS")]: classMeta("60.0"),
  [path.apex("SAFE")]: "public class SAFE {}",
  [path.apexMeta("SAFE")]: classMeta("67.0"),
  [path.apex("UNKNOWN")]: "public class UNKNOWN {}",
  [path.apex("CREATED")]: "public without sharing class CREATED {}",
  [path.apex("OPENED")]: "public without sharing class OPENED {}",
  [path.apex("REMOVED")]: "public class REMOVED {}",
  [path.apex("LOWERED")]: "public class LOWERED {}",
  [path.apexMeta("LOWERED")]: classMeta("60.0"),
  "destructiveChanges.xml": "<Package/>",
};

/** Nothing is different, and the settings of the project are broken. */
const UNCHANGED: Files = { [SETTINGS_FILE]: "{" };

let textCount = 0;

/** Keep placeholders, replace all other letters, and add a number that no other text has. */
function disguise(text: string): string {
  textCount += 1;
  const letters = text.replace(/\{\w+\}|[a-z]/gi, (found) => (found.length > 1 ? found : "ж"));
  return `${letters} ж${textCount}ж`;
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

/** The rules and messages of each file, after beforeAll changed their texts. */
const sections = new Map<string, Section>();

beforeAll(async () => {
  for (const folder of ["rules", "texts"]) {
    for (const file of readdirSync(new URL(`${folder}/`, SETTINGS))) {
      const module = await import(new URL(`${folder}/${file}`, SETTINGS).href);
      const containers = Object.values(module).filter((value) => folder === "texts" || !Array.isArray(value));
      containers.forEach(disguiseTexts);
      const section = containers.find(isSection);
      if (section) sections.set(file, section);
    }
  }
});

function isSection(value: unknown): value is Section {
  return typeof value === "object" && value !== null && "messages" in value;
}

/** Names of the rules and messages that are not in the output. "finds" is only for the README. */
function missingTexts(output: string): string[] {
  return [...sections].flatMap(([file, { rules, messages }]) => {
    const ofRules = Object.entries(rules).flatMap(([id, { reason, fix }]) => [
      [`${id} reason`, reason] as const,
      [`${id} fix`, fix] as const,
    ]);
    return [...ofRules, ...Object.entries(messages)]
      .filter(([, text]) => text !== undefined && !output.includes(numberOf(text)))
      .map(([name]) => `${file}: ${name}`);
  });
}

function numberOf(text: string): string {
  return /ж\d+ж$/.exec(text)?.[0] ?? text;
}

/** Words with normal small letters, without the paths and values of the project. */
function wordsLeft(text: string): string[] {
  const files = Object.keys(HEAD).flatMap((file) => [file, file.split("/").at(-1) ?? file]);
  const paths = files.toSorted((a, b) => b.length - a.length);
  const withoutPaths = paths.reduce((rest, file) => rest.replaceAll(file, ""), text);
  const words = withoutPaths.match(/[A-Za-z][\w-]*/g) ?? [];
  return [...new Set(words)].filter((word) => /[a-z]/.test(word) && !NOT_TRANSLATED.has(word));
}

describe("every text in the output comes from the settings", () => {
  it("the findings, the notes and the report, for every rule and message", async () => {
    const { reviewFiles } = await import("./helpers/review.js");
    const { releaseReport } = await import("../src/report/markdown.js");
    const { RULE_IDS } = await import("../src/rules/catalog.js");
    const results = [await reviewFiles(BASE, HEAD), await reviewFiles(UNCHANGED, UNCHANGED)];
    const texts = results.flatMap(({ findings, notes, notChecked }) => [
      ...findings.flatMap(({ access, reason, fix }) => [...access, reason, fix]),
      ...notes,
      ...notChecked.map(({ type }) => type),
    ]);
    const state = { name: "REF", commit: null };
    const reports = results.map((result) =>
      releaseReport({ base: state, head: state, fromSplit: true }, result),
    );

    const rulesFound = new Set(results.flatMap(({ findings }) => findings.map(({ rule }) => rule)));
    expect(RULE_IDS.filter((rule) => !rulesFound.has(rule))).toEqual([]);
    expect(texts.flatMap(wordsLeft)).toEqual([]);
    expect(reports.flatMap(wordsLeft)).toEqual([]);
    expect(sections.size).toBeGreaterThan(0);
    expect(missingTexts(texts.join("\n"))).toEqual([]);
    expect(reports.join("\n")).toContain("жжж");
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
