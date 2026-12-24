import type { Container } from "../metadata/container.js";
import type { PermissionSetGroup, Reference } from "../metadata/group.js";
import type { Grant } from "./grants.js";

export interface GroupGrant extends Grant {
  /** The permission set in the group that gives this right. */
  from: string;
}

export interface GroupAccess {
  group: PermissionSetGroup;
  /** What a member of the group really gets: all sets together, minus what is muted. */
  grants: Map<string, GroupGrant>;
  /** Rights that a set in the group gives, and that muting takes away again. */
  muted: Map<string, GroupGrant & { mutedBy: string }>;
  missingSets: Reference[];
  missingMutingSets: Reference[];
}

export type ContainerMap = ReadonlyMap<string, Container>;

export const nameKey = (name: string): string => name.toLowerCase();

export function groupAccess(
  group: PermissionSetGroup,
  permissionSets: ContainerMap,
  mutingSets: ContainerMap,
): GroupAccess {
  const access: GroupAccess = {
    group,
    grants: new Map(),
    muted: new Map(),
    missingSets: [],
    missingMutingSets: [],
  };

  const mutedKeys = new Map<string, string>();
  for (const reference of group.mutingSets) {
    const muting = mutingSets.get(nameKey(reference.name));
    if (!muting) access.missingMutingSets.push(reference);
    else for (const key of muting.grants.keys()) if (!mutedKeys.has(key)) mutedKeys.set(key, muting.name);
  }

  for (const reference of group.permissionSets) {
    const set = permissionSets.get(nameKey(reference.name));
    if (!set) {
      access.missingSets.push(reference);
      continue;
    }
    for (const [key, grant] of set.grants) {
      const mutedBy = mutedKeys.get(key);
      if (mutedBy !== undefined) {
        if (!access.muted.has(key)) access.muted.set(key, { ...grant, from: set.name, mutedBy });
      } else if (!access.grants.has(key)) {
        access.grants.set(key, { ...grant, from: set.name });
      }
    }
  }
  return access;
}
