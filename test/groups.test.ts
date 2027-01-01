import { describe, expect, it } from "vitest";
import type { Files } from "./helpers/memory.js";
import { reviewFiles } from "./helpers/review.js";
import {
  el,
  group,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  userPermission,
} from "./helpers/salesforce.js";

const FINANCE = path.permissionSet("Finance");
const TEAM = path.group("Team");
const MUTING = path.muting("Team_Muting");

const powerful = permissionSet(objectPermission("Donation__c", "rcedVM"));
const muteAll = mutingSet(objectPermission("Donation__c", "rcedVM"));

const mutedTeam: Files = {
  [FINANCE]: powerful,
  [MUTING]: muteAll,
  [TEAM]: group(["Finance"], ["Team_Muting"]),
};

const short = (findings: Awaited<ReturnType<typeof reviewFiles>>["findings"]) =>
  findings.map(({ rule, grantedBy, access, alsoThrough }) => ({
    rule,
    name: grantedBy.name,
    access,
    alsoThrough,
  }));

describe("muting", () => {
  it("does not report muted access when a set joins a group", async () => {
    const { findings, verdict } = await reviewFiles(
      { [FINANCE]: powerful, [MUTING]: muteAll, [TEAM]: group([], ["Team_Muting"]) },
      mutedTeam,
    );
    expect(findings).toEqual([]);
    expect(verdict).toBe("go");
  });

  it.each([
    ["the muting set is removed from the group", { ...mutedTeam, [TEAM]: group(["Finance"]) }, TEAM],
    ["the muting set mutes nothing any more", { ...mutedTeam, [MUTING]: mutingSet() }, MUTING],
    [
      "the muting set is deleted, but the group still names it",
      { [FINANCE]: powerful, [TEAM]: group(["Finance"], ["Team_Muting"]) },
      MUTING,
    ],
  ])("reports access that comes back: %s", async (_name, head, file) => {
    const { findings } = await reviewFiles(mutedTeam, head as Files);
    expect(short(findings)).toEqual([
      { rule: "OBJ-01", name: "Team", access: ["Donation__c: view all, modify all"], alsoThrough: [] },
      { rule: "OBJ-02", name: "Team", access: ["Donation__c: delete"], alsoThrough: [] },
      { rule: "OBJ-03", name: "Team", access: ["Donation__c: read, create, edit"], alsoThrough: [] },
    ]);
    expect(findings[0]).toMatchObject({ file, line: null });
    expect(findings[0]?.reason).toContain("was muted by `Team_Muting` before");
  });

  it("mutes only the rights in the muting set", async () => {
    const { findings } = await reviewFiles(
      {
        [FINANCE]: powerful,
        [MUTING]: mutingSet(objectPermission("Donation__c", "dVM")),
        [TEAM]: group([], ["Team_Muting"]),
      },
      {
        [FINANCE]: powerful,
        [MUTING]: mutingSet(objectPermission("Donation__c", "dVM")),
        [TEAM]: group(["Finance"], ["Team_Muting"]),
      },
    );
    expect(short(findings)).toEqual([
      { rule: "OBJ-03", name: "Team", access: ["Donation__c: read, create, edit"], alsoThrough: [] },
    ]);
  });

  it.each(["a-first", "other"])("finds a copy in the package %s that mutes less", async (folder) => {
    const copy = MUTING.replace("force-app", folder);
    const less = mutingSet(objectPermission("Donation__c", "rceVM"));
    const { findings } = await reviewFiles(mutedTeam, { ...mutedTeam, [copy]: less });
    expect(findings).toMatchObject([{ rule: "OBJ-02", access: ["Donation__c: delete"] }]);
    expect(findings[0]?.reason).toContain("was muted by `Team_Muting` before");
  });

  it("is limited to its own group", async () => {
    const { findings } = await reviewFiles(
      { ...mutedTeam, [FINANCE]: permissionSet(), [path.group("Office")]: group(["Finance"]) },
      { ...mutedTeam, [path.group("Office")]: group(["Finance"]) },
    );
    expect(findings.map(({ rule }) => rule)).toEqual(["OBJ-01", "OBJ-02", "OBJ-03"]);
    for (const entry of findings) expect(entry.alsoThrough).toEqual(["Office"]);
  });

  it("does not trust a muting set that is not in the project", async () => {
    const { findings, notes } = await reviewFiles(
      { [FINANCE]: powerful, [TEAM]: group([]) },
      { [FINANCE]: powerful, [TEAM]: group(["Finance"], ["vendor__Muting"]) },
    );
    expect(findings.map(({ rule }) => rule)).toEqual(["OBJ-01", "OBJ-02", "OBJ-03"]);
    expect(notes.join()).toContain("`vendor__Muting`, which is not in the project");
  });

  it("keeps the finding on the permission set when its new access is muted, but does not block the release", async () => {
    const { findings, verdict } = await reviewFiles({ ...mutedTeam, [FINANCE]: permissionSet() }, mutedTeam);
    expect(findings.map(({ rule }) => rule)).toEqual(["MUT-01"]);
    expect(verdict).toBe("go");
  });
});

describe("groups", () => {
  it("reports access of a set that joins a group, at the line of the set", async () => {
    const { findings, verdict } = await reviewFiles(
      { [FINANCE]: permissionSet(userPermission("ModifyAllData")), [TEAM]: group([]) },
      { [FINANCE]: permissionSet(userPermission("ModifyAllData")), [TEAM]: group(["Finance"]) },
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ rule: "SYS-01", file: TEAM, line: 4, grantedBy: { name: "Team" } });
    expect(findings[0]?.reason).toContain("Permission set `Finance` joined this group.");
    expect(verdict).toBe("no-go");
  });

  it("reports new access of a set once, and names the groups that get it too", async () => {
    const { findings } = await reviewFiles(
      { [FINANCE]: permissionSet(), [TEAM]: group(["Finance"]) },
      { [FINANCE]: permissionSet(userPermission("ViewAllData")), [TEAM]: group(["Finance"]) },
    );
    expect(short(findings)).toEqual([
      { rule: "SYS-01", name: "Finance", access: ["ViewAllData"], alsoThrough: ["Team"] },
    ]);
  });

  it("does not name a group that had the access already", async () => {
    const { findings } = await reviewFiles(
      {
        [FINANCE]: permissionSet(),
        [path.permissionSet("Boss")]: permissionSet(userPermission("ViewAllData")),
        [TEAM]: group(["Finance", "Boss"]),
      },
      {
        [FINANCE]: permissionSet(userPermission("ViewAllData")),
        [path.permissionSet("Boss")]: permissionSet(userPermission("ViewAllData")),
        [TEAM]: group(["Finance", "Boss"]),
      },
    );
    expect(short(findings)).toEqual([
      { rule: "SYS-01", name: "Finance", access: ["ViewAllData"], alsoThrough: [] },
    ]);
  });

  it("counts removed access once", async () => {
    const { findings, removedAccess } = await reviewFiles(
      { [FINANCE]: permissionSet(userPermission("ViewAllData")), [TEAM]: group(["Finance"]) },
      { [FINANCE]: permissionSet(), [TEAM]: group(["Finance"]) },
    );
    expect(findings).toEqual([]);
    expect(removedAccess).toBe(1);
  });

  it("is always active when only one of two packages asks for activation", async () => {
    const other = TEAM.replace("force-app", "other");
    const session = group(["Finance"], [], el("hasActivationRequired", "true"));
    const base = { [FINANCE]: powerful, [TEAM]: session, [other]: session };
    const { findings } = await reviewFiles(base, { ...base, [other]: group(["Finance"]) });
    expect(findings).toMatchObject([{ rule: "SES-01", grantedBy: { name: "Team" } }]);
  });

  it("finds a set by name even when upper and lower case are different", async () => {
    const { findings } = await reviewFiles(
      { [FINANCE]: permissionSet(), [TEAM]: group(["finance"]) },
      { [FINANCE]: permissionSet(userPermission("ViewAllData")), [TEAM]: group(["finance"]) },
    );
    expect(findings[0]?.alsoThrough).toEqual(["Team"]);
  });
});
