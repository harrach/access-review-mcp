import { describe, expect, it } from "vitest";
import { covers } from "../src/access/covers.js";
import { readApex } from "../src/metadata/apex.js";
import { classify, notCheckedType } from "../src/metadata/classify.js";
import { type Grant, type GrantKind, grantKey } from "../src/metadata/grant.js";
import { compareDefault } from "../src/rules/owd.js";
import { reviewFiles } from "./helpers/review.js";
import {
  classMeta,
  customField,
  customObject,
  el,
  fieldPermission,
  file,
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

const APP = "force-app/main/default";

describe("which file is what", () => {
  it.each([
    [`${APP}/permissionsets/Donor.permissionset-meta.xml`, "permissionSet", "Donor"],
    ["src/permissionsets/Donor.permissionset", "permissionSet", "Donor"],
    [`${APP}/permissionsets/Donor/Donor.permissionset-meta.xml`, "permissionSet", "Donor"],
    [`${APP}/permissionsets/Donor/Donor.classAccesses-meta.xml`, "permissionSetPart", "Donor"],
    [`${APP}/permissionsets/Donor/objectSettings/Case.objectSettings-meta.xml`, "permissionSetPart", "Donor"],
    [
      `${APP}/permissionsets/Donor/fieldPermissions/Case.X.fieldPermission-meta.xml`,
      "permissionSetPart",
      "Donor",
    ],
    [`${APP}/permissionsets/Donor/Case.objectSettings-meta.xml`, "permissionSetPart", "Donor"],
    [`${APP}/mutingpermissionsets/M.mutingpermissionset-meta.xml`, "mutingPermissionSet", "M"],
    [`${APP}/permissionsetgroups/G.permissionsetgroup-meta.xml`, "permissionSetGroup", "G"],
    [`${APP}/profiles/Site %26 Portal.profile-meta.xml`, "profile", "Site & Portal"],
    [`${APP}/profiles/50%.profile-meta.xml`, "profile", "50%"],
    [`${APP}/sharingRules/Case.sharingRules-meta.xml`, "sharingRules", "Case"],
    [`${APP}/sharingRules/Case/sharingOwnerRules/R.sharingOwnerRule-meta.xml`, "sharingRulePart", "Case"],
    [`${APP}/objects/Case/Case.object-meta.xml`, "object", "Case"],
    [`${APP}/objects/Case/fields/X__c.field-meta.xml`, "field", "Case.X__c"],
    [`${APP}/classes/deep/A.cls`, "apexClass", "A"],
    [`${APP}/classes/deep/A.cls-meta.xml`, "apexMeta", "A"],
  ])("%s", (name, kind, component) => {
    expect(classify(name)).toMatchObject({ path: name, kind, name: component });
    expect(notCheckedType(name)).toBeUndefined();
  });

  it.each([
    "README.md",
    ".permissionset-meta.xml",
    "LICENSE",
    "node_modules/pkg/permissionsets/A.permissionset-meta.xml",
    `${APP}/permissionsets/Donor/tabSettings/Home.tabSetting-meta.xml`,
    `${APP}/permissionsets/readme.txt`,
    `${APP}/permissionsets/Other.thing-meta.xml`,
    `${APP}/objects/Case/listViews/All.listView-meta.xml`,
    `${APP}/lwc/profile/profile.js`,
  ])("%s is not read", (name) => {
    expect(classify(name)).toBeUndefined();
    expect(notCheckedType(name)).toBeUndefined();
  });

  it.each([
    [`${APP}/settings/Sharing.settings-meta.xml`, "Sharing settings"],
    [`${APP}/settings/Security.settings-meta.xml`, "Security settings"],
    [`${APP}/settings/Case.settings-meta.xml`, undefined],
    [`${APP}/fieldRestrictionRules/A.rule-meta.xml`, "Field restriction rule"],
    [`${APP}/restrictionRules/A.rule-meta.xml`, "Restriction rule"],
    [`${APP}/sharingSets/A.sharingSet-meta.xml`, "Sharing set"],
    ["src/roles/Boss.role", "Role"],
    ["destructiveChangesPost.xml", "Deletion manifest"],
    ["node_modules/a/destructiveChanges.xml", undefined],
  ])("%s is on the list for people", (name, type) => {
    expect(classify(name)).toBeUndefined();
    expect(notCheckedType(name)).toBe(type);
  });
});

describe("access that includes other access", () => {
  const grant = (text: string): Grant => {
    const [kind, target, right] = text.split("|") as [GrantKind, string, string];
    return { key: grantKey(kind, target, right), kind, target, right, file: "f", line: 1 };
  };
  const check = (had: string, gets: string) => covers(new Map([[grant(had).key, grant(had)]]), grant(gets));

  it.each([
    ["system|ModifyAllData|on", "system|ViewAllData|on"],
    ["system|ModifyAllData|on", "object|Case|create"],
    ["system|ModifyAllData|on", "object|Case|edit"],
    ["system|ModifyAllData|on", "object|Case|delete"],
    ["system|ModifyAllData|on", "object|Case|modify all"],
    ["system|ViewAllData|on", "object|Case|read"],
    ["system|ViewAllData|on", "object|Case|view all"],
    ["system|ViewAllFieldsGlobal|on", "object|Case|view all fields"],
    ["system|ViewAllFieldsGlobal|on", "field|Case.X__c|read"],
    ["object|case|modify all", "object|Case|delete"],
    ["object|Case|modify all", "object|Case|view all"],
    ["object|Case|delete", "object|Case|edit"],
    ["object|Case|view all", "object|Case|read"],
    ["object|Case|view all fields", "field|Case.X__c|read"],
    ["field|Case.X__c|edit", "field|Case.X__c|read"],
  ])("%s includes %s", (had, gets) => expect(check(had, gets)).toBe(true));

  it.each([
    ["system|ViewAllData|on", "system|ModifyAllData|on"],
    ["system|ViewAllData|on", "object|Case|edit"],
    ["system|ViewAllData|on", "object|Case|modify all"],
    ["system|ModifyAllData|on", "system|ManageUsers|on"],
    ["system|ModifyAllData|on", "field|Case.X__c|read"],
    ["object|Case|modify all", "object|Case|create"],
    ["object|Case|modify all", "object|Contact|delete"],
    ["object|Case|view all", "object|Case|modify all"],
    ["object|Case|edit", "object|Case|delete"],
    ["object|Case|read", "object|Case|view all"],
    ["object|Case|view all fields", "field|Case.X__c|edit"],
    ["object|Case|view all fields", "field|Contact.X__c|read"],
    ["field|Case.X__c|read", "field|Case.X__c|edit"],
    ["apexClass|A|on", "page|A|on"],
  ])("%s does not include %s", (had, gets) => expect(check(had, gets)).toBe(false));
});

describe("reading Apex", () => {
  const classes = (source: string) =>
    readApex(source).classes.map(({ name, sharing }) => `${name} ${sharing}`);

  it.each([
    [
      "an end mark inside a string",
      "public class A { String s = 'it\\'s } class B {'; without sharing class C {} }",
      ["A none", "A.C without"],
    ],
    [
      "a string of several lines",
      "class A { String s = '''\n} without sharing class B {\n'''; class C {} }",
      ["A none", "A.C none"],
    ],
    [
      "words inside comments",
      "/* without sharing */ with sharing // without sharing\nclass A {}",
      ["A with"],
    ],
    ["a comment without an end", "class A {} /* class B {}", ["A none"]],
    ["a line comment at the end", "class A {} // class B {}", ["A none"]],
    ["several lines and large letters", "PUBLIC\n  WITHOUT\n  SHARING\n  CLASS\n  A {}", ["A without"]],
    [
      "the word class in code",
      "with sharing class A { Type t = B.class; void m() { Type u = C . class ; } }",
      ["A with"],
    ],
    [
      "blocks in methods",
      "class A { void m() { if (x) { y(); } } inherited sharing class B {} }",
      ["A none", "A.B inherited"],
    ],
    [
      "the declaration of the first class only",
      "without sharing class A { class B {} }",
      ["A without", "A.B none"],
    ],
  ])("is not confused by %s", (_name, source, expected) => expect(classes(source)).toEqual(expected));

  it("counts lines and knows test classes, interfaces and enums", () => {
    expect(readApex("\n\n@IsTest\nprivate\nclass A {}")).toMatchObject({
      isTest: true,
      classes: [{ line: 5 }],
    });
    expect(readApex("class A { @IsTest static void a() {} }").isTest).toBe(false);
    expect(readApex("public interface A {}")).toEqual({ classes: [], isTest: false, recognized: true });
    expect(readApex("trigger A on Case (before insert) {}").recognized).toBe(false);
  });

  it("says when the API version is not known", async () => {
    const result = await reviewFiles({}, { [path.apex("A")]: "class A {}" });
    expect(result.findings[0]).toMatchObject({ rule: "APX-02" });
    expect(result.findings[0]?.reason).toContain("API version is not in the files");
    const known = await reviewFiles(
      {},
      { [path.apex("A")]: "class A {}", [path.apexMeta("A")]: classMeta("60.0") },
    );
    expect(known.findings[0]?.reason).toContain("depends on the caller");
    const odd = await reviewFiles(
      {},
      { [path.apex("A")]: "class A {}", [path.apexMeta("A")]: classMeta("new") },
    );
    expect(odd.findings[0]?.reason).toContain("API version is not in the files");
  });
});

describe("default access", () => {
  it.each([
    ["Private", "Read", "wider"],
    ["Read", "ReadWrite", "wider"],
    ["ReadWrite", "ReadWriteTransfer", "wider"],
    ["ReadWrite", "Read", undefined],
    ["ReadWrite", "Private", undefined],
    ["read", "Read", undefined],
    [undefined, "Private", undefined],
    [undefined, "Read", "new"],
    ["Private", undefined, "unclear"],
    ["Private", "ControlledByParent", "unclear"],
    ["ControlledByParent", "Private", undefined],
    ["ControlledByParent", "Read", "unclear"],
  ])("from %s to %s", (before, after, expected) => {
    expect(compareDefault(before, after, false)).toBe(expected);
  });

  it("uses the most open value when an object is in two packages", async () => {
    const other = `other/main/default/objects/Case/Case.object-meta.xml`;
    const base = { [path.object("Case")]: customObject("Private"), [other]: customObject("Read") };
    const same = await reviewFiles(base, { ...base, [path.object("Case")]: customObject("Read") });
    expect(same.findings).toEqual([]);
    const wider = await reviewFiles(base, { ...base, [other]: customObject("ReadWrite") });
    expect(wider.findings).toMatchObject([{ rule: "OWD-02", file: other }]);
  });

  it("does not show a broken object file as removed", async () => {
    const { findings } = await reviewFiles(
      { [path.object("Case")]: customObject("Private", "Private") },
      { [path.object("Case")]: "<CustomObject>" },
    );
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-01"]);
  });
});

describe("more access", () => {
  const rulesOf = async (base: Record<string, string>, head: Record<string, string>) =>
    (await reviewFiles(base, head)).findings.map(({ rule, access }) => [rule, ...access]);

  it.each([
    ["ModifyAllData", "GST-01"],
    ["ManageSharing", "GST-01"],
    ["RunReports", "GST-02"],
  ])("a guest profile with %s", async (name, rule) => {
    expect(await rulesOf({}, { [path.profile("Site")]: profile(GUEST, userPermission(name)) })).toEqual([
      [rule, name],
    ]);
  });

  it.each([
    ["ALL", "see all objects, read all data, read data through a parent, use"],
    ["", "see all objects, read all data, read data through a parent, use"],
    ["CONTROLLED_BY_PARENT", "see all objects, read data through a parent, use"],
    ["NONE", "see all objects, use"],
  ])("a data space with data access level %j", async (level, rights) => {
    const scope = el(
      "dataspaceScopes",
      level ? el("dataAccessLevel", level) : undefined,
      el("dataspaceScope", "Donors"),
      el("objectAccessLevel", "ALL_IN_DATASPACE"),
    );
    const [[rule, access = ""] = []] = await rulesOf({}, { [path.permissionSet("A")]: permissionSet(scope) });
    expect(rule).toBe("ACC-01");
    expect(access.replace("data space Donors: ", "").split(", ").sort()).toEqual(rights.split(", ").sort());
  });

  it("counts edit access to a field as read access, even when the file says something else", async () => {
    const entry = el(
      "fieldPermissions",
      el("editable", "true"),
      el("field", "Case.Color__c"),
      el("readable", "false"),
    );
    expect(await rulesOf({}, { [path.permissionSet("A")]: permissionSet(entry) })).toEqual([
      ["FLD-02", "Case.Color__c: read, edit"],
    ]);
  });

  it("reads the classification of a field inside an object file", async () => {
    const object = file(
      "CustomObject",
      el("fields", el("fullName", "Story__c"), el("securityClassification", "Mission Critical")),
      el("fields", el("fullName", "Color__c"), el("securityClassification", "Public")),
    );
    const set = permissionSet(
      fieldPermission("Case.Story__c", "read"),
      fieldPermission("Case.Color__c", "read"),
    );
    const base = { "src/objects/Case.object": object };
    expect(await rulesOf(base, { ...base, [path.permissionSet("A")]: set })).toEqual([
      ["FLD-01", "Case.Story__c: read"],
      ["FLD-02", "Case.Color__c: read"],
    ]);
  });

  it("does not let a change hide a field by removing its classification", async () => {
    const files = (level: string, right: "none" | "read") => ({
      [path.field("Case", "Story__c")]: customField("Story__c", el("securityClassification", level)),
      [path.permissionSet("A")]: permissionSet(fieldPermission("Case.Story__c", right)),
    });
    expect(await rulesOf(files("Restricted", "none"), files("Public", "read"))).toEqual([
      ["FLD-01", "Case.Story__c: read"],
    ]);
  });

  it("does not report activation for a permission set without access", async () => {
    const set = (value: string) => ({
      [path.permissionSet("A")]: permissionSet(el("hasActivationRequired", value)),
    });
    expect(await rulesOf(set("true"), set("false"))).toEqual([]);
  });

  it("reads a permission set that is split into one file per entry", async () => {
    const folder = `${APP}/permissionsets/A`;
    const head = {
      [`${folder}/A.permissionset-meta.xml`]: permissionSet(),
      [`${folder}/userPermissions/ModifyAllData.userPermission-meta.xml`]: file(
        "UserPermission",
        el("enabled", "true"),
        el("name", "ModifyAllData"),
      ),
      [`${folder}/dataspaceScopes/D.dataspaceScope-meta.xml`]: file(
        "DataspaceScope",
        el("dataAccessLevel", "NONE"),
        el("dataspaceScope", "D"),
      ),
    };
    expect(await rulesOf({}, head)).toEqual([
      ["SYS-01", "ModifyAllData"],
      ["ACC-01", "data space D: use"],
    ]);
  });

  it("says who a changed account rule is for", async () => {
    const rule = (...levels: string[]) =>
      sharingRules(
        el(
          "sharingOwnerRules",
          el("fullName", "R"),
          el("accessLevel", "Read"),
          el("accountSettings", ...levels),
          el("sharedTo", el("role", "Office")),
        ),
      );
    const { findings } = await reviewFiles(
      { [path.sharing("Account")]: rule(el("contactAccessLevel", "Read")) },
      { [path.sharing("Account")]: rule(el("caseAccessLevel", "Edit"), el("contactAccessLevel", "Read")) },
    );
    expect(findings).toMatchObject([{ rule: "SHR-03", line: 7 }]);
    expect(findings[0]?.reason).toContain(
      "The Case access of the account rule changes from `None` to `Edit`.",
    );
  });
});

describe("access that is taken away", () => {
  const set = (...rights: string[]) => permissionSet(...rights.map((name) => userPermission(name)));
  const removed = async (base: Record<string, string>, head: Record<string, string>) =>
    (await reviewFiles(base, head)).removedAccess;
  const team = { [path.group("Team")]: group(["A"], ["M"]) };

  it("is counted once for a permission set, also when it is in a group", async () => {
    const rest = { ...team, [path.muting("M")]: mutingSet() };
    const base = { ...rest, [path.permissionSet("A")]: set("RunReports", "ApiEnabled") };
    expect(await removed(base, { ...rest, [path.permissionSet("A")]: set("RunReports") })).toBe(1);
    expect(await removed(base, rest)).toBe(2);
  });

  it("is counted for a group when it is muted, or when the group is deleted", async () => {
    const sets = { [path.permissionSet("A")]: set("RunReports", "ApiEnabled") };
    const base = { ...sets, ...team, [path.muting("M")]: mutingSet() };
    expect(
      await removed(base, { ...base, [path.muting("M")]: mutingSet(userPermission("ApiEnabled")) }),
    ).toBe(1);
    expect(await removed(base, sets)).toBe(2);
  });

  it("is counted for a profile only when the file says so", async () => {
    const base = {
      [path.profile("P")]: profile("Salesforce", objectPermission("Case", "rc"), userPermission("X")),
    };
    const head = { [path.profile("P")]: profile("Salesforce", objectPermission("Case", "r")) };
    const result = await reviewFiles(base, head);
    expect(result.removedAccess).toBe(1);
    expect(result.notes.join()).toContain("without being set to false: 1.");
  });
});
