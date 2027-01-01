import { describe, expect, it } from "vitest";
import { explain } from "../src/explain/explain.js";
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

/** As retrieved from an org with a namespace: only the group uses the namespace in names. */
const project = (namespace: unknown): Files => ({ "sfdx-project.json": JSON.stringify({ namespace }) });
const SALES = path.permissionSet("Sales");
const MUTING = path.muting("Team_Muting");
const TEAM = path.group("Team");

const canDelete = permissionSet(objectPermission("Donation__c", "red"));
const BASE: Files = {
  ...project("Acme"),
  [SALES]: canDelete,
  [MUTING]: mutingSet(objectPermission("Donation__c", "d")),
  [TEAM]: group(["Acme__Sales"], ["Acme__Team_Muting"]),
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
    expect((await explain(new MemorySnapshot(BASE), { name: "Sales" })).inGroups).toEqual(["Team"]);
  });

  it("prefers a file with exactly the name in the group", async () => {
    const files = {
      ...BASE,
      [path.permissionSet("Acme__Sales")]: permissionSet(userPermission("RunReports")),
    };
    expect((await explain(new MemorySnapshot(files), { name: "Team" })).includes).toEqual(["Acme__Sales"]);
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
      "Permission sets of group `Team` that are not in the project: `Acme__Sales`. Their access is not included.",
    );
  });

  it("is a finding and not also a note when it is new", async () => {
    const { findings, notes } = await reviewFiles(BASE, {
      ...BASE,
      [TEAM]: group(["Acme__Sales", "Gone"], ["Acme__Team_Muting"]),
    });
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-02"]);
    expect(notes).toEqual([]);
  });
});
