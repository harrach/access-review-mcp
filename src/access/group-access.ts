import type { ContainerMap } from "../metadata/container.js";
import type { Grant } from "../metadata/grant.js";
import type { PermissionSetGroup, Reference } from "../metadata/group.js";
import { nameKey } from "../metadata/names.js";

export interface GroupGrant extends Grant {
  /** The permission set in the group that gives this right. */
  from: string;
}

export interface MutedGrant extends GroupGrant {
  mutedBy: string;
}

export interface GroupAccess {
  group: PermissionSetGroup;
  /** What a member of the group really gets: all sets together, minus what is muted. */
  grants: Map<string, GroupGrant>;
  /** Rights that a set in the group gives, and that muting takes away again. */
  muted: Map<string, MutedGrant>;
  missingSets: Reference[];
  missingMutingSets: Reference[];
}

export function groupAccess(
  group: PermissionSetGroup,
  permissionSets: ContainerMap,
  mutingSets: ContainerMap,
): GroupAccess {
  const mutedBy = mutingSetByKey(group, mutingSets);
  const grants = new Map<string, GroupGrant>();
  const muted = new Map<string, MutedGrant>();
  for (const { name } of group.permissionSets) {
    const set = permissionSets.get(nameKey(name));
    if (!set) continue;
    for (const [key, grant] of set.grants) {
      const mutingSet = mutedBy.get(key);
      if (mutingSet === undefined) setIfNew(grants, key, { ...grant, from: set.name });
      else setIfNew(muted, key, { ...grant, from: set.name, mutedBy: mutingSet });
    }
  }
  return {
    group,
    grants,
    muted,
    missingSets: missingFrom(permissionSets, group.permissionSets),
    missingMutingSets: missingFrom(mutingSets, group.mutingSets),
  };
}

/** For each muted right, the name of the first set that mutes it. */
function mutingSetByKey(group: PermissionSetGroup, mutingSets: ContainerMap): Map<string, string> {
  const mutedBy = new Map<string, string>();
  for (const { name } of group.mutingSets) {
    const mutingSet = mutingSets.get(nameKey(name));
    if (!mutingSet) continue;
    for (const key of mutingSet.grants.keys()) setIfNew(mutedBy, key, mutingSet.name);
  }
  return mutedBy;
}

function missingFrom(containers: ContainerMap, references: readonly Reference[]): Reference[] {
  return references.filter(({ name }) => !containers.has(nameKey(name)));
}

function setIfNew<T>(map: Map<string, T>, key: string, value: T): void {
  if (!map.has(key)) map.set(key, value);
}
