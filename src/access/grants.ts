export type GrantKind =
  | "system"
  | "object"
  | "field"
  | "apexClass"
  | "page"
  | "flow"
  | "customPermission"
  | "externalCredential"
  | "externalDataSource"
  | "agent"
  | "customSetting"
  | "customMetadataType"
  | "dataSpace"
  | "other";

/** One single right, such as "delete on Donation__c". */
export interface Grant {
  key: string;
  kind: GrantKind;
  /** Object, Object.Field, class name, permission name... */
  target: string;
  right: string;
  file: string;
  line: number;
}

export type GrantMap = ReadonlyMap<string, Grant>;

/** Order in which rights are shown. */
export const OBJECT_RIGHTS = [
  "read",
  "create",
  "edit",
  "delete",
  "view all",
  "modify all",
  "view all fields",
] as const;

export type ObjectRight = (typeof OBJECT_RIGHTS)[number];

/** API names are not case-sensitive, so keys are in lower case. */
export function grantKey(kind: GrantKind, target: string, right: string): string {
  return `${kind}|${target.toLowerCase()}|${right}`;
}

export function objectOfField(field: string): string {
  return field.split(".")[0] ?? field;
}

const system = (name: string) => grantKey("system", name, "on");

/**
 * True when the earlier access already includes this right, directly or through a wider one.
 * Example: replacing "Modify All" with "edit" and "delete" gives nobody anything new.
 */
export function covers(earlier: GrantMap, grant: Grant): boolean {
  if (earlier.has(grant.key)) return true;
  const has = (...keys: string[]) => keys.some((key) => earlier.has(key));

  if (grant.kind === "system") {
    return grant.target.toLowerCase() === "viewalldata" && has(system("ModifyAllData"));
  }
  if (grant.kind === "object") {
    const on = (...rights: ObjectRight[]) =>
      has(...rights.map((right) => grantKey("object", grant.target, right)));
    switch (grant.right as ObjectRight) {
      case "read":
        return (
          on("edit", "delete", "view all", "modify all") ||
          has(system("ViewAllData"), system("ModifyAllData"))
        );
      case "create":
        return has(system("ModifyAllData"));
      case "edit":
        return on("delete", "modify all") || has(system("ModifyAllData"));
      case "delete":
        return on("modify all") || has(system("ModifyAllData"));
      case "view all":
        return on("modify all") || has(system("ViewAllData"), system("ModifyAllData"));
      case "modify all":
        return has(system("ModifyAllData"));
      case "view all fields":
        return has(system("ViewAllFieldsGlobal"));
    }
  }
  if (grant.kind === "field" && grant.right === "read") {
    return has(
      grantKey("field", grant.target, "edit"),
      grantKey("object", objectOfField(grant.target), "view all fields"),
      system("ViewAllFieldsGlobal"),
    );
  }
  return false;
}
