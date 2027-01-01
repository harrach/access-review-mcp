import { describe, expect, it } from "vitest";
import { explain } from "../src/explain/explain.js";
import { releaseReport } from "../src/report/markdown.js";
import { type Files, MemorySnapshot } from "./helpers/memory.js";
import { reviewFiles } from "./helpers/review.js";
import {
  group,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  userPermission,
} from "./helpers/salesforce.js";

/** As retrieved from an org with a namespace: only the group uses it, and only for permission sets. */
const project = (namespace: unknown): Files => ({ "sfdx-project.json": JSON.stringify({ namespace }) });
const SALES = path.permissionSet("Sales");
const MUTING = path.muting("Team_Muting");
const TEAM = path.group("Team");

const canDelete = permissionSet(objectPermission("Donation__c", "red"));
const BASE: Files = {
  ...project("Acme"),
  [SALES]: canDelete,
  [MUTING]: mutingSet(objectPermission("Donation__c", "d")),
  [TEAM]: group(["Acme__Sales"], ["Team_Muting"]),
};

describe("a project with a namespace", () => {
  it("finds access that is not muted any more", async () => {
    const { findings, notes } = await reviewFiles(BASE, { ...BASE, [MUTING]: mutingSet() });
    expect(findings).toMatchObject([{ rule: "OBJ-02", file: MUTING, grantedBy: { name: "Team" } }]);
    expect(notes).toEqual([]);
  });

  it("names the group that gets new access of a set, in upper or lower case", async () => {
    const base = { ...BASE, [TEAM]: group(["ACME__sales"]) };
    const head = { ...base, [SALES]: permissionSet(userPermission("ViewAllData")) };
    const { findings } = await reviewFiles(base, head);
    expect(findings).toMatchObject([{ rule: "SYS-01", alsoThrough: ["Team"] }]);
  });

  it("explains the group and the set", async () => {
    const team = await explain(new MemorySnapshot(BASE), { name: "Team" });
    expect(team).toMatchObject({
      includes: ["Sales"],
      muted: [{ access: "Donation__c: delete", mutedBy: "Team_Muting" }],
      notes: [],
    });
    for (const name of ["Sales", "Acme__Sales"]) {
      expect(await explain(new MemorySnapshot(BASE), { name })).toMatchObject({
        name: "Sales",
        inGroups: ["Team"],
      });
    }
  });

  it("reads two files as one set when only one has the namespace in its name", async () => {
    const copy = path.permissionSet("Acme__Sales");
    const head = { ...BASE, [copy]: permissionSet(userPermission("ViewAllData")) };
    const { findings } = await reviewFiles(BASE, head);
    expect(findings).toMatchObject([
      { rule: "SYS-01", file: copy, grantedBy: { name: "Sales" }, alsoThrough: ["Team"] },
    ]);
  });

  it("also accepts the namespace in the name of a muting set", async () => {
    const base = { ...BASE, [TEAM]: group(["Acme__Sales"], ["Acme__Team_Muting"]) };
    const { findings, notes } = await reviewFiles(base, { ...base, [MUTING]: mutingSet() });
    expect(findings).toMatchObject([{ rule: "OBJ-02", file: MUTING }]);
    expect(notes).toEqual([]);
  });

  it.each(["Acme", "Zeta"])("finds a copy of a muting set that mutes less: %s", async (namespace) => {
    const base = { ...BASE, ...project(namespace), [TEAM]: group([`${namespace}__Sales`], ["Team_Muting"]) };
    const copy = path.muting(`${namespace}__Team_Muting`);
    const { findings } = await reviewFiles(base, { ...base, [copy]: mutingSet() });
    expect(findings).toMatchObject([{ rule: "OBJ-02", file: copy, grantedBy: { name: "Team" } }]);
  });

  it("accepts an exact copy of a muting set", async () => {
    const copy = { [path.muting("Acme__Team_Muting")]: BASE[MUTING] ?? "" };
    const { findings } = await reviewFiles(BASE, { ...BASE, ...copy });
    expect(findings).toEqual([]);
  });

  it("does not use a set for the namespace of a different package", async () => {
    const team = group(["Acme__Sales"], ["Vendor__Team_Muting"]);
    const { findings, notes } = await reviewFiles(BASE, { ...BASE, [TEAM]: team });
    expect(findings.map(({ rule }) => rule)).toEqual(["OBJ-02"]);
    expect(notes.join()).toContain("`Vendor__Team_Muting`, which is not in the project");
  });

  it("does not let a change choose the namespace for its own review", async () => {
    const head = { ...BASE, ...project("Vendor"), [TEAM]: group(["Acme__Sales"], ["Vendor__Team_Muting"]) };
    const { findings } = await reviewFiles(BASE, head);
    expect(findings.map(({ rule }) => rule)).toEqual(["OBJ-02"]);
  });

  it("does not report a set as new in the group when its file is deleted", async () => {
    const { [SALES]: _, ...head } = BASE;
    const { findings, notes } = await reviewFiles(BASE, head);
    expect(findings).toEqual([]);
    expect(notes.join()).toContain("not in the project: `Sales`.");
  });

  it("shows the file of a muting set that is deleted", async () => {
    const { [MUTING]: _, ...head } = BASE;
    const { findings } = await reviewFiles(BASE, head);
    expect(findings).toMatchObject([{ rule: "OBJ-02", file: MUTING }]);
  });

  it("does not let a new file with the namespace in its name hide that a muting set is empty", async () => {
    const copy = { [path.muting("Acme__Team_Muting")]: BASE[MUTING] ?? "" };
    const { findings } = await reviewFiles(BASE, { ...BASE, ...copy, [MUTING]: mutingSet() });
    expect(findings).toMatchObject([{ rule: "OBJ-02", file: MUTING }]);
  });

  it("accepts a muting set whose file gets a name with the namespace", async () => {
    const { [MUTING]: content = "", ...others } = BASE;
    const head = { ...others, [path.muting("Acme__Team_Muting")]: content };
    const { findings, notes } = await reviewFiles(BASE, head);
    expect([findings, notes]).toEqual([[], []]);
  });
});

describe("a set of a group that is not in the project", () => {
  it.each([
    ["no project file", {}],
    ["no namespace", project("")],
    ["a namespace that is not a text", project(["Acme"])],
    ["a project file that is null", { "sfdx-project.json": "null" }],
    ["a broken project file", { "sfdx-project.json": "{" }],
  ])("is in a note when it was there before: %s", async (_name, projectFile) => {
    const { "sfdx-project.json": _, ...files } = BASE;
    const base: Files = { ...files, ...projectFile };
    const { findings, notes } = await reviewFiles(base, { ...base, [SALES]: permissionSet() });
    expect(findings).toEqual([]);
    expect(notes).toContain(
      "Permission sets that are in a group, but not in the project: `Acme__Sales`. Their access is not included.",
    );
  });

  it("is in one note for all groups, so that the report still shows the other notes", async () => {
    const groups = Array.from({ length: 20 }, (_, index) => [
      path.group(`Team_${index}`),
      group(["Vendor__B", index % 2 ? "Vendor__A" : "vendor__a"]),
    ]);
    const base: Files = { ...Object.fromEntries(groups), [SALES]: permissionSet() };
    const result = await reviewFiles(base, { ...base, [SALES]: canDelete, ".access-review.json": "{}" });
    expect(result.notes).toHaveLength(2);
    expect(result.notes[0]).toMatch(/not in the project: `vendor__a`, `Vendor__B`\./i);
    const state = { name: "main", commit: null };
    const report = releaseReport({ base: state, head: state, fromSplit: false }, result);
    expect(report).toContain("This change also edits `.access-review.json`");
  });

  it("is a finding and not also a note when it is new", async () => {
    const { findings, notes } = await reviewFiles(BASE, {
      ...BASE,
      [TEAM]: group(["Acme__Sales", "Gone"], ["Team_Muting"]),
    });
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-02"]);
    expect(notes).toEqual([]);
  });
});
