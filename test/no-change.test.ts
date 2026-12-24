import { describe, expect, it } from "vitest";
import type { Files } from "./helpers/memory.js";
import { reviewFiles } from "./helpers/review.js";
import {
  classMeta,
  criteriaRule,
  criterion,
  customObject,
  el,
  fieldPermission,
  file,
  GUEST,
  group,
  guestRule,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  profile,
  sharingRules,
  userPermission,
} from "./helpers/salesforce.js";

const rule = criteriaRule(
  "Big",
  "Edit",
  el("role", "Finance"),
  criterion("A__c", "1"),
  criterion("B__c", "2"),
);

const project: Files = {
  [path.permissionSet("Finance")]: permissionSet(
    userPermission("ModifyAllData"),
    objectPermission("Donation__c", "rcedVM"),
    objectPermission("Shift__c", "r"),
    fieldPermission("Contact.Birthdate", "edit"),
  ),
  [path.muting("Mute")]: mutingSet(userPermission("ModifyAllData"), objectPermission("Shift__c", "r")),
  [path.group("Team")]: group(["Finance", "Other"], ["Mute"]),
  [path.profile("Website")]: profile(GUEST, objectPermission("Event__c", "rc"), userPermission("ApiEnabled")),
  [path.object("Donation__c")]: customObject("ReadWrite", "Read"),
  [path.sharing("Donation__c")]: sharingRules(
    rule,
    guestRule("Public", criterion("C__c", "3"), criterion("D__c", "4")),
  ),
  [path.apex("Service")]: "public without sharing class Service {\n  public void run() {}\n}\n",
  [path.apexMeta("Service")]: classMeta("60.0"),
};

function changeAll(change: (text: string, path: string) => string): Files {
  return Object.fromEntries(Object.entries(project).map(([name, text]) => [name, change(text, name)]));
}

/** Turn the order of the child elements around, on every level. */
function reversed(text: string): string {
  const [head = "", ...rest] = text.split("\n");
  const lines = rest.filter(Boolean);
  const turn = (block: string[]): string[] => {
    const parts: string[][] = [];
    let depth = 0;
    for (const line of block) {
      if (depth === 0) parts.push([]);
      parts.at(-1)?.push(line);
      const opens = /^\s*<[^/][^>]*>$/.test(line) && !line.trim().endsWith("/>");
      if (opens) depth += 1;
      else if (/^\s*<\//.test(line)) depth -= 1;
    }
    return parts
      .reverse()
      .flatMap((part) =>
        part.length > 2 ? [part[0] ?? "", ...turn(part.slice(1, -1)), part.at(-1) ?? ""] : part,
      );
  };
  return `${[head, ...turn(lines)].join("\n")}\n`;
}

const isXml = (name: string) => name.endsWith(".xml");

describe("no finding when nothing really changes", () => {
  it.each<[string, Files]>([
    ["the same files", project],
    ["elements in another order", changeAll((text, name) => (isXml(name) ? reversed(text) : text))],
    ["Windows line ends", changeAll((text) => text.replaceAll("\n", "\r\n"))],
    ["tabs instead of spaces", changeAll((text) => text.replaceAll("    ", "\t"))],
    [
      "everything on one line",
      changeAll((text, name) => (isXml(name) ? text.replace(/>\s+</g, "><") : text.replace(/\s+/g, " "))),
    ],
    [
      "XML comments and a byte order mark",
      changeAll((text, name) =>
        isXml(name) ? `\uFEFF${text.replace(/<label>/, "<!-- new --><label>")}` : `// note\n${text}`,
      ),
    ],
    ["new labels", changeAll((text) => text.replace("<label>Test</label>", "<label>New text</label>"))],
    [
      "files moved to another package",
      Object.fromEntries(
        Object.entries(project).map(([name, text]) => [name.replace("force-app/", "packages/core/"), text]),
      ),
    ],
  ])("%s", async (_name, head) => {
    const { findings, verdict } = await reviewFiles(project, head);
    expect(findings).toEqual([]);
    expect(verdict).toBe("go");
  });

  it("the test for another order really changes the order", () => {
    const name = path.permissionSet("Finance");
    const text = project[name] ?? "";
    expect(reversed(text)).not.toBe(text);
    expect(reversed(text).split("\n").sort()).toEqual(text.split("\n").sort());
  });
});

describe("split files", () => {
  const FOLDER = "force-app/main/default/permissionsets/Finance";
  const whole: Files = {
    [path.permissionSet("Finance")]: permissionSet(
      userPermission("ModifyAllData"),
      objectPermission("Donation__c", "rcedVM"),
      fieldPermission("Donation__c.Amount__c", "edit"),
    ),
    [path.sharing("Donation__c")]: sharingRules(rule),
  };
  const single = (root: string, element: string) => {
    const tag = /^<(\w+)>/.exec(element)?.[1] ?? "";
    return file(root, element.slice(tag.length + 3, -(tag.length + 4)).trim());
  };
  const rulePart = {
    "force-app/main/default/sharingRules/Donation__c/Donation__c.sharingRules-meta.xml": sharingRules(),
    "force-app/main/default/sharingRules/Donation__c/sharingCriteriaRules/Big.sharingCriteriaRule-meta.xml":
      single("SharingCriteriaRule", rule),
  };
  const current: Files = {
    [`${FOLDER}/Finance.permissionset-meta.xml`]: permissionSet(),
    [`${FOLDER}/Finance.userPermission-meta.xml`]: file("PermissionSet", userPermission("ModifyAllData")),
    [`${FOLDER}/objectSettings/Donation__c.objectSettings-meta.xml`]: file(
      "PermissionSet",
      objectPermission("Donation__c", "rcedVM"),
      fieldPermission("Donation__c.Amount__c", "edit"),
    ),
    ...rulePart,
  };
  const older: Files = {
    [`${FOLDER}/Finance.permissionset-meta.xml`]: permissionSet(),
    [`${FOLDER}/userPermissions/ModifyAllData.userPermission-meta.xml`]: single(
      "UserPermission",
      userPermission("ModifyAllData"),
    ),
    [`${FOLDER}/objectPermissions/Donation__c.objectPermission-meta.xml`]: single(
      "ObjectPermission",
      objectPermission("Donation__c", "rcedVM"),
    ),
    [`${FOLDER}/fieldPermissions/Donation__c.Amount__c.fieldPermission-meta.xml`]: single(
      "FieldPermission",
      fieldPermission("Donation__c.Amount__c", "edit"),
    ),
    [`${FOLDER}/tabSettings/Donation__c.tabSetting-meta.xml`]: file("TabSetting", el("tab", "Donation__c")),
    ...rulePart,
  };

  it.each([
    ["current format", current],
    ["older format", older],
  ])("splitting a file is not a change: %s", async (_name, split) => {
    expect((await reviewFiles(whole, split)).findings).toEqual([]);
    expect((await reviewFiles(split, whole)).findings).toEqual([]);
  });

  it.each([
    ["current format", current],
    ["older format", older],
  ])("finds the same access as in one file: %s", async (_name, split) => {
    const rules = async (files: Files) =>
      (await reviewFiles({}, files)).findings.map(({ rule: id, access }) => [id, access]);
    expect(await rules(split)).toEqual(await rules(whole));
    expect((await rules(split)).map(([id]) => id)).toEqual([
      "SYS-01",
      "OBJ-01",
      "OBJ-02",
      "SHR-03",
      "FLD-02",
      "OBJ-03",
    ]);
  });
});

describe("the result is always the same", () => {
  it("does not depend on the order of the files", async () => {
    const turned = Object.fromEntries(Object.entries(project).reverse());
    const first = await reviewFiles({}, project);
    expect(first.findings.length).toBeGreaterThan(5);
    expect(JSON.stringify(await reviewFiles({}, turned))).toBe(JSON.stringify(first));
  });
});
