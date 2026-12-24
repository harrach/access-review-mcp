/** Small builders for Salesforce metadata files. All names are invented. */

const NAMESPACE = 'xmlns="http://soap.sforce.com/2006/04/metadata"';
const BASE = "force-app/main/default";

type Child = string | undefined;

export function el(name: string, ...children: Child[]): string {
  const inner = children.filter((child) => child !== undefined);
  if (inner.length === 1 && !inner[0]?.startsWith("<")) return `<${name}>${inner[0]}</${name}>`;
  const body = inner.map((child) => child.replace(/^/gm, "    ")).join("\n");
  return `<${name}>\n${body}\n</${name}>`;
}

export function file(root: string, ...children: Child[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${el(root, ...children).replace(`<${root}>`, `<${root} ${NAMESPACE}>`)}\n`;
}

const on = (value: boolean) => String(value);

export const userPermission = (name: string, enabled = true) =>
  el("userPermissions", el("enabled", on(enabled)), el("name", name));

/** Rights: r, c, e, d = read, create, edit, delete; V, M, F = view all, modify all, view all fields. */
export const objectPermission = (object: string, rights: string) =>
  el(
    "objectPermissions",
    el("allowCreate", on(rights.includes("c"))),
    el("allowDelete", on(rights.includes("d"))),
    el("allowEdit", on(rights.includes("e"))),
    el("allowRead", on(rights.includes("r"))),
    el("modifyAllRecords", on(rights.includes("M"))),
    el("object", object),
    rights.includes("F") ? el("viewAllFields", "true") : undefined,
    el("viewAllRecords", on(rights.includes("V"))),
  );

export const fieldPermission = (field: string, right: "read" | "edit" | "none") =>
  el(
    "fieldPermissions",
    el("editable", on(right === "edit")),
    el("field", field),
    el("readable", on(right !== "none")),
  );

export const classAccess = (name: string, enabled = true) =>
  el("classAccesses", el("apexClass", name), el("enabled", on(enabled)));

export const flowAccess = (name: string) => el("flowAccesses", el("enabled", "true"), el("flow", name));

export const permissionSet = (...children: Child[]) =>
  file("PermissionSet", ...children, el("label", "Test"));
export const mutingSet = (...children: Child[]) =>
  file("MutingPermissionSet", ...children, el("label", "Test"));
export const profile = (license: string, ...children: Child[]) =>
  file("Profile", ...children, el("userLicense", license));
export const GUEST = "Guest User License";
export const INTERNAL = "Salesforce";

export const group = (sets: string[], muting: string[] = [], ...children: Child[]) =>
  file(
    "PermissionSetGroup",
    ...children,
    el("label", "Test"),
    ...muting.map((name) => el("mutingPermissionSets", name)),
    ...sets.map((name) => el("permissionSets", name)),
  );

export const customObject = (internal?: string, external?: string) =>
  file(
    "CustomObject",
    external === undefined ? undefined : el("externalSharingModel", external),
    el("label", "Test"),
    internal === undefined ? undefined : el("sharingModel", internal),
  );

export const customField = (name: string, ...children: Child[]) =>
  file("CustomField", el("fullName", name), ...children, el("type", "Text"));

export const criterion = (field: string, value: string) =>
  el("criteriaItems", el("field", field), el("operation", "equals"), el("value", value));

export const criteriaRule = (name: string, access: string, sharedTo: string, ...children: Child[]) =>
  el(
    "sharingCriteriaRules",
    el("fullName", name),
    el("accessLevel", access),
    el("label", name),
    el("sharedTo", sharedTo),
    ...children,
  );

export const guestRule = (name: string, ...children: Child[]) =>
  el(
    "sharingGuestRules",
    el("fullName", name),
    el("accessLevel", "Read"),
    el("label", name),
    el("sharedTo", el("guestUser", "Website")),
    ...children,
  );

export const sharingRules = (...rules: string[]) => file("SharingRules", ...rules);

export const classMeta = (version: string) =>
  file("ApexClass", el("apiVersion", version), el("status", "Active"));

export const path = {
  permissionSet: (name: string) => `${BASE}/permissionsets/${name}.permissionset-meta.xml`,
  muting: (name: string) => `${BASE}/mutingpermissionsets/${name}.mutingpermissionset-meta.xml`,
  group: (name: string) => `${BASE}/permissionsetgroups/${name}.permissionsetgroup-meta.xml`,
  profile: (name: string) => `${BASE}/profiles/${name}.profile-meta.xml`,
  object: (name: string) => `${BASE}/objects/${name}/${name}.object-meta.xml`,
  field: (object: string, name: string) => `${BASE}/objects/${object}/fields/${name}.field-meta.xml`,
  sharing: (object: string) => `${BASE}/sharingRules/${object}.sharingRules-meta.xml`,
  apex: (name: string) => `${BASE}/classes/${name}.cls`,
  apexMeta: (name: string) => `${BASE}/classes/${name}.cls-meta.xml`,
};
