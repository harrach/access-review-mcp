import { covers, includesObjectRights } from "../../access/covers.js";
import { nameKey } from "../../metadata/names.js";
import type { NewGrant } from "./grant-findings.js";

/**
 * Salesforce requires rights on every object, nearly always "View All", in a permission set with
 * ViewAllData. Hundreds of findings about single objects would then hide all others. So take out the
 * rights on objects that a new system permission includes, and count their objects at that permission.
 */
export function joinIncludedAccess(newGrants: readonly NewGrant[]): NewGrant[] {
  const permissions = newGrants
    .filter(({ grant, rule }) => includesObjectRights(grant) && rule !== "MUT-01")
    .map((permission) => ({
      permission,
      asMap: new Map([[permission.grant.key, permission.grant]]),
      objects: new Set<string>(),
    }));
  const others = newGrants.filter((newGrant) => {
    if (newGrant.grant.kind === "system") return false;
    const wider =
      newGrant.grant.kind === "object"
        ? permissions.find(
            ({ permission, asMap }) =>
              covers(asMap, newGrant.grant) && reachesSamePeople(permission, newGrant),
          )
        : undefined;
    wider?.objects.add(nameKey(newGrant.grant.target));
    return wider === undefined;
  });
  const objectsByKey = new Map(permissions.map(({ permission, objects }) => [permission, objects.size]));
  const system = newGrants
    .filter(({ grant }) => grant.kind === "system")
    .map((newGrant) => ({ ...newGrant, includedObjects: objectsByKey.get(newGrant) ?? 0 }));
  return [...system, ...others];
}

/** False when a group mutes the permission but not the right on the object, or the cause is different. */
function reachesSamePeople(permission: NewGrant, { cause, alsoThrough = [] }: NewGrant): boolean {
  return (
    permission.cause?.key === cause?.key &&
    alsoThrough.every((group) => permission.alsoThrough?.includes(group))
  );
}
