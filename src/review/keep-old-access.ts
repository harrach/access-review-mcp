import type { LoadedAccess } from "../load/access.js";
import type { Container } from "../metadata/container.js";
import type { AccessState } from "../rules/access/comparison.js";

/** The access in the files, without the list of problems. */
export function stateOf(loaded: LoadedAccess): AccessState {
  return {
    permissionSets: loaded.permissionSets.items,
    mutingSets: loaded.mutingSets.items,
    groups: loaded.groups.items,
    profiles: loaded.profiles.items,
  };
}

/** Use the old version of everything that cannot be read now, so that nothing looks removed. */
export function keepOldAccess(now: AccessState, old: AccessState): AccessState {
  return {
    permissionSets: replaceBroken(now.permissionSets, old.permissionSets, addOldGrants),
    mutingSets: replaceBroken(now.mutingSets, old.mutingSets, addOldGrants),
    groups: replaceBroken(now.groups, old.groups, (_broken, oldGroup) => oldGroup),
    profiles: replaceBroken(now.profiles, old.profiles, addOldGrants),
  };
}

function replaceBroken<T extends { broken: boolean }>(
  now: ReadonlyMap<string, T>,
  old: ReadonlyMap<string, T>,
  repair: (broken: T, old: T) => T,
): Map<string, T> {
  return new Map(
    [...now].map(([key, item]) => {
      const oldItem = old.get(key);
      return [key, item.broken && oldItem ? repair(item, oldItem) : item];
    }),
  );
}

/**
 * Permission sets and profiles can have many files. New access in the files that can be read is
 * still found.
 */
function addOldGrants(broken: Container, old: Container): Container {
  return {
    ...broken,
    grants: new Map([...old.grants, ...broken.grants]),
    sessionBased: broken.mainFiles > 0 ? broken.sessionBased : old.sessionBased,
  };
}
