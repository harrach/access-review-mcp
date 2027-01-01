import { covers } from "../../access/covers.js";
import type { GroupAccess } from "../../access/group-access.js";
import { isForGuests } from "../../metadata/container.js";
import type { Grant, GrantMap } from "../../metadata/grant.js";
import { nameKey } from "../../metadata/names.js";
import { compareText } from "../../text/compare.js";
import {
  type AccessChanges,
  type AccessComparison,
  type EffectiveState,
  NO_GRANTS,
  noChanges,
  notCovered,
} from "./comparison.js";
import { grantFindings, type NewGrant } from "./grant-findings.js";
import { ruleForGrant } from "./rule-for-grant.js";
import { sessionFindings } from "./session.js";

/** The new rights of each permission set, by the name key of the set. */
export type GainedBySet = ReadonlyMap<string, GrantMap>;

export function gainedByPermissionSets({ before, after }: AccessComparison): GainedBySet {
  return new Map(
    [...after.permissionSets].map(([key, set]) => [
      key,
      notCovered(set.grants, before.permissionSets.get(key)?.grants ?? NO_GRANTS),
    ]),
  );
}

export function reviewPermissionSets(comparison: AccessComparison, gainedBySet: GainedBySet): AccessChanges {
  const { before, after, isSensitive } = comparison;
  const changes = noChanges();
  for (const [key, set] of after.permissionSets) {
    const old = before.permissionSets.get(key);
    changes.removed += notCovered(old?.grants ?? NO_GRANTS, set.grants).size;
    changes.findings.push(...sessionFindings("PermissionSet", old, set, set.grants.size > 0));

    const groups = groupsWith(key, after);
    const forGuests = isForGuests(old) || isForGuests(set);
    const newGrants = [...(gainedBySet.get(key) ?? NO_GRANTS).values()].map(
      (grant): NewGrant => ({
        grant,
        rule: isMutedInAll(groups, grant) ? "MUT-01" : ruleForGrant(grant, forGuests, isSensitive),
        alsoThrough: groupsThatNowGive(grant, groups, before),
      }),
    );
    changes.findings.push(
      ...grantFindings({ type: "PermissionSet", name: set.name }, newGrants, isSensitive),
    );
  }
  for (const [key, old] of before.permissionSets) {
    if (!after.permissionSets.has(key)) changes.removed += old.grants.size;
  }
  return changes;
}

/** Groups that include the permission set, by the name key of the group. */
function groupsWith(setKey: string, { groupAccess }: EffectiveState): Map<string, GroupAccess> {
  return new Map(
    [...groupAccess].filter(([, { group }]) =>
      group.permissionSets.some((reference) => nameKey(reference.name) === setKey),
    ),
  );
}

/** False when the permission set is not in a group, because then nothing mutes it. */
function isMutedInAll(groups: ReadonlyMap<string, GroupAccess>, grant: Grant): boolean {
  return groups.size > 0 && [...groups.values()].every(({ grants }) => !grants.has(grant.key));
}

/** Names of the groups that give a right now, but did not give it before. */
function groupsThatNowGive(
  grant: Grant,
  groups: ReadonlyMap<string, GroupAccess>,
  before: EffectiveState,
): string[] {
  return [...groups]
    .filter(([, { grants }]) => grants.has(grant.key))
    .filter(([key]) => !covers(before.groupAccess.get(key)?.grants ?? NO_GRANTS, grant))
    .map(([, { group }]) => group.name)
    .sort(compareText);
}
