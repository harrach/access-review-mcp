import { describe, expect, it } from "vitest";
import { readSharingRules } from "../src/metadata/sharing.js";
import { RULES, type RuleId } from "../src/rules/catalog.js";
import { finding } from "../src/rules/finding.js";
import { compareFilters } from "../src/rules/sharing.js";
import { countFindings, verdictFor } from "../src/rules/verdict.js";
import { parseXml } from "../src/source/xml.js";
import { reviewFiles } from "./helpers/review.js";
import {
  classAccess,
  criteriaRule,
  criterion,
  customObject,
  el,
  fieldPermission,
  GUEST,
  group,
  mutingSet,
  path,
  permissionSet,
  profile,
  sharingRules,
  userPermission,
} from "./helpers/salesforce.js";

const make = (rule: RuleId) =>
  finding({ rule, file: "f", line: 1, type: "File", name: "n", access: [], reason: "" });

describe("the verdict", () => {
  it.each([
    [[], "go"],
    [["OBJ-03"], "go"],
    [["SYS-03", "OBJ-03"], "go"],
    [["OBJ-02"], "go with fixes"],
    [["SYS-02"], "go with fixes"],
    [["SYS-02", "OBJ-02", "OBJ-03"], "go with fixes"],
    [["SYS-01"], "no-go"],
    [["SYS-01", "SYS-02", "OBJ-02"], "no-go"],
  ] as Array<[RuleId[], string]>)("of %j is %s", (rules, verdict) => {
    const counts = countFindings(rules.map(make));
    expect(verdictFor(counts)).toBe(verdict);
    for (const rule of rules) expect(counts[RULES[rule].severity]).toBeGreaterThan(0);
  });
});

describe("filters of sharing rules", () => {
  const rule = (logic: string, ...values: string[]) => {
    const text = sharingRules(
      criteriaRule(
        "R",
        "Read",
        el("role", "Office"),
        logic ? el("booleanFilter", logic) : undefined,
        ...values.map((value) => criterion("Status", value)),
      ),
    );
    const [first] = readSharingRules("Case", "f", parseXml(Buffer.from(text), ["SharingRules"]));
    if (!first) throw new Error("no rule");
    return first;
  };

  it.each([
    ["same order", rule("", "A", "B"), rule("", "A", "B"), "same"],
    ["other order", rule("", "A", "B"), rule("", "B", "A"), "same"],
    ["one line more", rule("", "A"), rule("", "A", "B"), "narrower"],
    ["one line less", rule("", "A", "B"), rule("", "A"), "wider"],
    ["another value", rule("", "A"), rule("", "B"), "unclear"],
    ["same logic", rule("1 OR 2", "A", "B"), rule("1  or 2", "A", "B"), "same"],
    ["logic with other lines", rule("1 OR 2", "A", "B"), rule("1 OR 2", "A", "C"), "unclear"],
    ["logic with another order", rule("1 AND 2", "A", "B"), rule("1 AND 2", "B", "A"), "unclear"],
    ["other logic", rule("1 AND 2", "A", "B"), rule("1 OR 2", "A", "B"), "unclear"],
    ["new logic", rule("", "A", "B"), rule("1 OR 2", "A", "B"), "unclear"],
  ])("%s", (_name, before, after, expected) => expect(compareFilters(before, after)).toBe(expected));
});

describe("changed sharing rules", () => {
  const files = (...children: string[]) => ({
    [path.sharing("Case")]: sharingRules(criteriaRule("R", "Read", el("role", "Office"), ...children)),
  });
  const extra = (tag: string, value: string) => el(tag, value);

  it("finds a switch that adds records, but not one that was on before", async () => {
    const off = files(extra("includeHVUOwnedRecords", "false"), extra("includeRecordsOwnedByAll", "true"));
    const on = files(extra("includeHVUOwnedRecords", "true"), extra("includeRecordsOwnedByAll", "true"));
    const { findings } = await reviewFiles(off, on);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.reason).toContain("includeHVUOwnedRecords is now on");
    expect(findings[0]?.reason).not.toContain("includeRecordsOwnedByAll");
    expect((await reviewFiles(on, off)).findings).toEqual([]);
    expect((await reviewFiles(on, on)).findings).toEqual([]);
  });

  it("treats any rule for a guest user as a guest rule", async () => {
    const head = {
      [path.sharing("Case")]: sharingRules(criteriaRule("R", "Read", el("guestUser", "Website"))),
    };
    expect((await reviewFiles({}, head)).findings).toMatchObject([{ rule: "SHR-01" }]);
  });
});

describe("files that cannot be read", () => {
  it("does not show a broken group as changed access", async () => {
    const sets = { [path.permissionSet("A")]: permissionSet(userPermission("ModifyAllData")) };
    const base = {
      ...sets,
      [path.muting("M")]: mutingSet(userPermission("ModifyAllData")),
      [path.group("Team")]: group(["A"], ["M"]),
    };
    const { findings, removedAccess } = await reviewFiles(base, {
      ...base,
      [path.group("Team")]: "<PermissionSetGroup><label>",
    });
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-01"]);
    expect(removedAccess).toBe(0);
  });

  it.each([
    ["group", path.group("New"), "<PermissionSetGroup><label>"],
    ["permission set", path.permissionSet("New"), "<PermissionSet><label>"],
    ["profile", path.profile("New"), "<Profile><label>"],
    ["object", path.object("New"), "<CustomObject><label>"],
    ["Apex class", path.apex("New"), "nothing"],
    [
      "sharing rule without a level",
      path.sharing("Case"),
      sharingRules(el("sharingOwnerRules", el("fullName", "R"))),
    ],
  ])("reports a new broken %s once", async (_name, file, content) => {
    const { findings, verdict } = await reviewFiles({}, { [file]: content });
    expect(findings).toMatchObject([{ rule: "CHK-01", file }]);
    expect(verdict).toBe("go with fixes");
  });

  it("reports a broken object file once, although two steps of the review read it", async () => {
    const { findings } = await reviewFiles(
      {},
      {
        "src/objects/Case.object": "<CustomObject>",
        [path.permissionSet("A")]: permissionSet(fieldPermission("Case.Color__c", "read")),
      },
    );
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-01", "FLD-02"]);
  });

  it("uses the old version of a broken muting permission set, so its access stays muted", async () => {
    const base = {
      [path.permissionSet("A")]: permissionSet(classAccess("Service")),
      [path.muting("M")]: mutingSet(classAccess("Service")),
      [path.group("Team")]: group(["A"], ["M"]),
    };
    const { findings } = await reviewFiles(base, { ...base, [path.muting("M")]: "<MutingPermissionSet>" });
    expect(findings.map(({ rule }) => rule)).toEqual(["CHK-01"]);
  });

  it("does not count the access of a broken permission set as removed", async () => {
    const set = path.permissionSet("A");
    const { removedAccess } = await reviewFiles(
      { [set]: permissionSet(classAccess("Service")) },
      { [set]: "<PermissionSet>" },
    );
    expect(removedAccess).toBe(0);
  });

  it("shows everything as new when only the old version is broken, and says so", async () => {
    const set = path.permissionSet("A");
    const result = await reviewFiles(
      { [set]: "<x" },
      { [set]: permissionSet(userPermission("ModifyAllData")) },
    );
    expect(result.findings.map(({ rule }) => rule)).toEqual(["SYS-01"]);
    expect(result.notes.join()).toContain("The old version of `force-app");
  });
});

describe("texts", () => {
  it("say what a strong permission means, and why a field is sensitive", async () => {
    const { findings } = await reviewFiles(
      {},
      {
        [path.permissionSet("A")]: permissionSet(userPermission("ManageUsers")),
        [path.profile("Site")]: profile(
          GUEST,
          fieldPermission("Contact.Passport_Number__c", "read"),
          el("fieldPermissions", el("editable", "false"), el("field", "Contact.Color__c")),
        ),
      },
    );
    expect(findings.map(({ rule, reason }) => [rule, reason])).toEqual([
      [
        "GST-01",
        "Guest users are not logged in. Anyone on the internet can use this access. The field is sensitive: its name suggests it.",
      ],
      ["SYS-01", "With this permission, a user can create users and change what they can do."],
    ]);
  });

  it("say how the default access changes", async () => {
    const change = async (before: string | undefined, after: string) => {
      const file = path.object("Case");
      const result = await reviewFiles({ [file]: customObject(before) }, { [file]: customObject(after) });
      return result.findings.map(({ rule, reason }) => `${rule} ${reason}`);
    };
    const all = "It applies to all records.";
    expect(await change("Private", "Read")).toEqual([
      `OWD-02 The default access for internal users changes from \`Private\` to \`Read\`. ${all}`,
    ]);
    expect(await change(undefined, "Read")).toEqual([
      `OWD-03 The default access for internal users is \`Read\`, and it was not in the files before. ${all}`,
    ]);
    expect(await change(undefined, "ControlledByParent")).toEqual([
      "OWD-03 The default access for internal users changes from not in the files to `ControlledByParent`. The files do not show if that is more or less access.",
    ]);
  });

  it("has no notes when there is nothing to say", async () => {
    const base = { [path.object("Case")]: customObject("Private") };
    expect((await reviewFiles(base, { [path.object("Case")]: customObject("Read") })).notes).toEqual([]);
  });
});
