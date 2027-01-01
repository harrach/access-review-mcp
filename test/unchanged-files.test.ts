import { describe, expect, it } from "vitest";
import { review } from "../src/review/review.js";
import { type Files, MemorySnapshot } from "./helpers/memory.js";
import { reviewFiles } from "./helpers/review.js";
import {
  classAccess,
  customField,
  fieldPermission,
  file,
  group,
  path,
  permissionSet,
} from "./helpers/salesforce.js";

/** Remembers which files the review read. The comparison of the two states uses raw() instead. */
class RecordingSnapshot extends MemorySnapshot {
  readonly filesRead: string[] = [];

  override async read(paths: readonly string[]) {
    this.filesRead.push(...paths);
    return super.read(paths);
  }
}

const FIELD = path.field("Case", "Color__c");
const SAME = path.permissionSet("Same");
const CHANGED = path.permissionSet("Changed");

const BASE: Files = {
  [SAME]: permissionSet(fieldPermission("Case.Color__c", "read")),
  [CHANGED]: permissionSet(),
  [FIELD]: customField("Color__c"),
};

describe("files that are the same in both states", () => {
  it("are read only in the old state", async () => {
    const before = new RecordingSnapshot(BASE);
    const after = new RecordingSnapshot({ ...BASE, [CHANGED]: permissionSet(classAccess("Service")) });
    const { findings } = await review(before, after);
    expect(findings).toMatchObject([{ rule: "ACC-01", grantedBy: { name: "Changed" } }]);
    expect(before.filesRead).toEqual(expect.arrayContaining([SAME, CHANGED, FIELD]));
    expect(after.filesRead).toEqual([CHANGED]);
  });

  it("are still reported when they are broken", async () => {
    const base = { ...BASE, [SAME]: "<PermissionSet>", [FIELD]: "<CustomField>" };
    const access = permissionSet(fieldPermission("Case.Color__c", "read"));
    const { findings, notes } = await reviewFiles(base, { ...base, [CHANGED]: access });
    expect(findings.map(({ rule, file }) => [rule, file])).toEqual([
      ["CHK-01", FIELD],
      ["CHK-01", SAME],
      ["FLD-02", CHANGED],
    ]);
    expect(notes.join()).toContain(`The old version of \`${SAME}\``);
  });

  it("still count when a group starts to use them", async () => {
    const team = path.group("Team");
    const { findings } = await reviewFiles(
      { ...BASE, [team]: group([]) },
      { ...BASE, [team]: group(["Same"]) },
    );
    expect(findings).toMatchObject([{ rule: "FLD-02", grantedBy: { name: "Team" } }]);
  });

  it("still count when another file of the same permission set is different", async () => {
    const part = (entry: string) =>
      `force-app/main/default/permissionsets/Split/${entry}/Split.${entry}-meta.xml`;
    const classes = part("classAccesses");
    const pages = part("pageAccesses");
    const page = (enabled: string) =>
      file("PageAccess", `<apexPage>Home</apexPage><enabled>${enabled}</enabled>`);
    const base = {
      [classes]: file("ClassAccess", "<apexClass>Service</apexClass><enabled>true</enabled>"),
      [pages]: page("false"),
    };
    const { findings, removedAccess } = await reviewFiles(base, { ...base, [pages]: page("true") });
    expect(findings).toMatchObject([{ rule: "ACC-01", access: ["page Home"] }]);
    expect(removedAccess).toBe(0);
  });
});
