import { type Grant, type GrantMap, grantKey, type ObjectRight } from "../metadata/grant.js";
import { nameKey, objectOfField } from "../metadata/names.js";

interface WiderAccess {
  /** Rights on the same object. */
  rights: readonly ObjectRight[];
  systemPermissions: readonly string[];
}

/** For each right on an object, all access that includes it. */
const INCLUDES_OBJECT_RIGHT: Readonly<Record<ObjectRight, WiderAccess>> = {
  read: {
    rights: ["edit", "delete", "view all", "modify all"],
    systemPermissions: ["ViewAllData", "ModifyAllData"],
  },
  create: { rights: [], systemPermissions: ["ModifyAllData"] },
  edit: { rights: ["delete", "modify all"], systemPermissions: ["ModifyAllData"] },
  delete: { rights: ["modify all"], systemPermissions: ["ModifyAllData"] },
  "view all": { rights: ["modify all"], systemPermissions: ["ViewAllData", "ModifyAllData"] },
  "modify all": { rights: [], systemPermissions: ["ModifyAllData"] },
  "view all fields": { rights: [], systemPermissions: ["ViewAllFieldsGlobal"] },
};

const PERMISSIONS_ON_OBJECTS: ReadonlySet<string> = new Set(
  Object.values(INCLUDES_OBJECT_RIGHT).flatMap(({ systemPermissions }) => systemPermissions.map(nameKey)),
);

/** True for a system permission that includes rights on all objects, such as ViewAllData. */
export function includesObjectRights({ kind, target }: Grant): boolean {
  return kind === "system" && PERMISSIONS_ON_OBJECTS.has(nameKey(target));
}

/**
 * True when the earlier access already includes this right, directly or through a wider one.
 * Example: replacing "Modify All" with "edit" and "delete" gives nobody anything new.
 */
export function covers(earlier: GrantMap, grant: Grant): boolean {
  return earlier.has(grant.key) || widerKeys(grant).some((key) => earlier.has(key));
}

function widerKeys(grant: Grant): string[] {
  switch (grant.kind) {
    case "system":
      return nameKey(grant.target) === "viewalldata" ? [systemKey("ModifyAllData")] : [];
    case "object": {
      const { rights, systemPermissions } = INCLUDES_OBJECT_RIGHT[grant.right as ObjectRight];
      return [
        ...rights.map((right) => grantKey("object", grant.target, right)),
        ...systemPermissions.map(systemKey),
      ];
    }
    case "field":
      if (grant.right !== "read") return [];
      return [
        grantKey("field", grant.target, "edit"),
        grantKey("object", objectOfField(grant.target), "view all fields"),
        systemKey("ViewAllFieldsGlobal"),
      ];
    default:
      return [];
  }
}

function systemKey(permission: string): string {
  return grantKey("system", permission, "on");
}
