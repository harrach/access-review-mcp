import { describe, expect, it } from "vitest";
import { reviewFiles } from "./helpers/review.js";
import {
  GUEST,
  group,
  INTERNAL,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  profile,
  userPermission,
} from "./helpers/salesforce.js";

const SET = path.permissionSet("Boss");
const TEAM = path.group("Team");
const MUTING = path.muting("Team_Muting");

const OBJECTS = Array.from({ length: 200 }, (_, index) => `Object_${index}__c`);
const viewAllOnObjects = OBJECTS.map((object) => objectPermission(object, "rV"));
const count = (objects: number) => `Number of objects: ${objects}.`;

const rulesOf = ({ findings }: Awaited<ReturnType<typeof reviewFiles>>) => findings.map(({ rule }) => rule);

describe("rights on objects that a new system permission includes", () => {
  it.each([
    ["a permission set", SET, permissionSet, "SYS-01"],
    ["a profile", path.profile("Boss"), (...children: string[]) => profile(INTERNAL, ...children), "SYS-01"],
    [
      "a guest profile",
      path.profile("Site"),
      (...children: string[]) => profile(GUEST, ...children),
      "GST-01",
    ],
  ])("are in the finding of the permission: %s", async (_name, file, build, rule) => {
    const head = { [file]: build(userPermission("ViewAllData"), ...viewAllOnObjects) };
    const { findings } = await reviewFiles({ [file]: build() }, head);
    expect(findings).toMatchObject([{ rule, access: ["ViewAllData"] }]);
    expect(findings[0]?.reason).toContain(count(200));
  });

  it("are in the finding of the group when a set joins it", async () => {
    const set = permissionSet(userPermission("ViewAllData"), ...viewAllOnObjects);
    const { findings } = await reviewFiles(
      { [SET]: set, [TEAM]: group([]) },
      { [SET]: set, [TEAM]: group(["Boss"]) },
    );
    expect(findings).toMatchObject([{ rule: "SYS-01", grantedBy: { name: "Team" } }]);
    expect(findings[0]?.reason).toContain(count(200));
  });

  it("does not hide rights that the permission does not include", async () => {
    const head = permissionSet(userPermission("ViewAllData"), objectPermission("Donation__c", "redVM"));
    const result = await reviewFiles({ [SET]: permissionSet() }, { [SET]: head });
    expect(result.findings.map(({ rule, access }) => [rule, ...access])).toEqual([
      ["SYS-01", "ViewAllData"],
      ["OBJ-01", "Donation__c: modify all"],
      ["OBJ-02", "Donation__c: delete"],
      ["OBJ-03", "Donation__c: edit"],
    ]);
  });

  it("does not use a permission that gives no access to objects", async () => {
    const head = permissionSet(userPermission("ManageUsers"), objectPermission("Donation__c", "V"));
    const result = await reviewFiles({ [SET]: permissionSet() }, { [SET]: head });
    expect(rulesOf(result)).toEqual(["SYS-01", "OBJ-01"]);
    expect(result.findings[0]?.reason).not.toContain("Number of objects");
  });

  it.each([
    ["the only group", [TEAM]],
    ["one of two groups", [TEAM, path.group("Office")]],
  ])("keeps the finding for the object when %s mutes only the permission", async (_name, groups) => {
    const base = {
      [SET]: permissionSet(),
      [MUTING]: mutingSet(userPermission("ViewAllData")),
      ...Object.fromEntries(
        groups.map((file) => [file, group(["Boss"], file === TEAM ? ["Team_Muting"] : [])]),
      ),
    };
    const head = {
      ...base,
      [SET]: permissionSet(userPermission("ViewAllData"), objectPermission("Donation__c", "V")),
    };
    const { findings } = await reviewFiles(base, head);
    const onObject = findings.find(({ rule }) => rule === "OBJ-01");
    expect(onObject).toMatchObject({ access: ["Donation__c: view all"] });
    expect(onObject?.alsoThrough).toContain("Team");
  });
});
