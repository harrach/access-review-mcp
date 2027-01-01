import { describe, expect, it } from "vitest";
import { explain } from "../src/explain/explain.js";
import { MemorySnapshot } from "./helpers/memory.js";
import {
  classAccess,
  customField,
  el,
  fieldPermission,
  GUEST,
  group,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  profile,
  userPermission,
} from "./helpers/salesforce.js";

const files = {
  [path.permissionSet("Finance")]: permissionSet(
    userPermission("ViewAllData"),
    userPermission("RunReports"),
    objectPermission("Donation__c", "red"),
    fieldPermission("Donation__c.Amount__c", "edit"),
    fieldPermission("Contact.Notes__c", "read"),
    classAccess("DonationService"),
  ),
  [path.permissionSet("Office")]: permissionSet(objectPermission("Donation__c", "rc")),
  [path.muting("Mute")]: mutingSet(userPermission("ViewAllData"), objectPermission("Donation__c", "d")),
  [path.group("Team")]: group(
    ["Finance", "Office", "vendor__Set"],
    ["Mute"],
    el("hasActivationRequired", "true"),
  ),
  [path.profile("Website Profile")]: profile(GUEST, objectPermission("Event__c", "r")),
  [path.profile("Finance")]: profile("Salesforce"),
  [path.field("Contact", "Notes__c")]: customField("Notes__c", el("securityClassification", "Confidential")),
};
const ask = (name: string, more: { type?: "PermissionSet" | "Profile"; object?: string } = {}) =>
  explain(new MemorySnapshot(files), { name, ...more });

describe("explain_access", () => {
  it("explains a permission set", async () => {
    expect(await ask("finance", { type: "PermissionSet" })).toMatchObject({
      type: "PermissionSet",
      name: "Finance",
      files: [path.permissionSet("Finance")],
      systemPermissions: [
        { name: "ViewAllData", strength: "critical", meaning: "see every record", from: [] },
        { name: "RunReports", strength: "normal", meaning: null, from: [] },
      ],
      objects: [
        {
          object: "Contact",
          rights: [],
          fieldsRead: 1,
          fieldsEdit: 0,
          sensitiveFields: ["Contact.Notes__c: read"],
        },
        {
          object: "Donation__c",
          rights: ["read", "edit", "delete"],
          fieldsRead: 1,
          fieldsEdit: 1,
          sensitiveFields: [],
        },
      ],
      fields: [],
      otherAccess: ["Apex class DonationService"],
      inGroups: ["Team"],
    });
  });

  it("explains a group after muting, and says where the access comes from", async () => {
    const result = await ask("Team");
    expect(result).toMatchObject({
      type: "PermissionSetGroup",
      sessionBased: true,
      systemPermissions: [{ name: "RunReports", from: ["Finance"] }],
      includes: ["Finance", "Office", "vendor__Set"],
      muted: [
        { access: "Donation__c: delete", mutedBy: "Mute" },
        { access: "ViewAllData", mutedBy: "Mute" },
      ],
    });
    expect(result.objects.find(({ object }) => object === "Donation__c")).toMatchObject({
      rights: ["read", "create", "edit"],
      from: ["Finance", "Office"],
    });
    expect(result.notes.join()).toContain("`vendor__Set` is in the group but not in the project");
  });

  it("lists the fields of one object", async () => {
    const result = await ask("Finance", { type: "PermissionSet", object: "contact" });
    expect(result.objects.map(({ object }) => object)).toEqual(["Contact"]);
    expect(result.fields).toEqual([{ field: "Contact.Notes__c", right: "read", sensitive: true }]);
  });

  it("explains a guest profile", async () => {
    const result = await ask("Website Profile");
    expect(result).toMatchObject({ type: "Profile", isGuest: true, license: GUEST });
    expect(result.notes.join()).toContain("profile can be incomplete");
  });

  it("asks for the type when a name is not unique, and says when a name does not exist", async () => {
    await expect(ask("Finance")).rejects.toThrow(
      "More than one component has that name: PermissionSet, Profile.",
    );
    await expect(ask("Nothing")).rejects.toThrow("no permission set, group or profile with that name");
  });

  it("says when a file could not be read", async () => {
    const broken = new MemorySnapshot({ ...files, [path.permissionSet("Office")]: "<PermissionSet>" });
    expect((await explain(broken, { name: "Team" })).notes.join()).toContain("this answer is not complete");
  });
});
