import type { GroupAccess } from "../../access/group-access.js";
import { type Container, isForGuests } from "../../metadata/container.js";
import type { Grant, GrantMap } from "../../metadata/grant.js";
import type { PermissionSetGroup, Reference } from "../../metadata/group.js";
import { nameKey } from "../../metadata/names.js";
import { CHECKS } from "../../settings/rules/checks.js";
import { GROUPS } from "../../settings/rules/groups.js";
import { compareText } from "../../text/compare.js";
import { fill } from "../../text/fill.js";
import { quoteName } from "../../text/sanitize.js";
import { type Finding, finding } from "../finding.js";
import {
  type AccessChanges,
  type AccessComparison,
  type EffectiveState,
  NO_GRANTS,
  noChanges,
  notCovered,
} from "./comparison.js";
import { type Cause, grantFindings, type NewGrant } from "./grant-findings.js";
import type { GainedBySet } from "./permission-sets.js";
import { ruleForGrant } from "./rule-for-grant.js";
import { sessionFindings } from "./session.js";

const { messages } = GROUPS;

/** A permission set in a group that gives a certain right. */
interface SetInGroup {
  reference: Reference;
  set: Container;
}

/** Find access that people get because a group changed, and not because a permission set changed. */
export function reviewGroups(comparison: AccessComparison, gainedBySet: GainedBySet): AccessChanges {
  const { before, after, isSensitive } = comparison;
  const changes = noChanges();
  const missingSets: Reference[] = [];
  for (const [key, now] of after.groupAccess) {
    const { group } = now;
    const old = before.groupAccess.get(key);
    const newGrants = newGrantsOfGroup(comparison, old, now, gainedBySet);
    changes.removed += countLostByGroup(old, now.grants, after);
    changes.findings.push(
      ...sessionFindings("PermissionSetGroup", old?.group, group, now.grants.size > 0),
      ...newUnknownSets(old, now),
      ...grantFindings({ type: "PermissionSetGroup", name: group.name }, newGrants, isSensitive),
    );
    missingSets.push(...now.missingSets.filter(wasInGroup(old)));
    changes.notes.push(...now.missingMutingSets.map((reference) => missingMutingNote(group, reference)));
  }
  for (const [key, old] of before.groupAccess) {
    if (!after.groupAccess.has(key)) changes.removed += countLostByGroup(old, NO_GRANTS, after);
  }
  changes.notes.push(...missingSetsNotes(missingSets));
  return changes;
}

function newGrantsOfGroup(
  { before, after, isSensitive }: AccessComparison,
  old: GroupAccess | undefined,
  now: GroupAccess,
  gainedBySet: GainedBySet,
): NewGrant[] {
  const newGrants: NewGrant[] = [];
  for (const grant of notCovered(now.grants, old?.grants ?? NO_GRANTS).values()) {
    const givers = setsThatGive(grant, now.group, after);
    // Already reported on the permission set itself, with this group in "alsoThrough".
    const isReported = givers.some(({ reference }) =>
      gainedBySet.get(nameKey(reference.name))?.has(grant.key),
    );
    if (isReported) continue;
    const forGuests = givers.some(({ set }) => isForGuests(set));
    newGrants.push({
      grant,
      rule: ruleForGrant(grant, forGuests, isSensitive),
      cause: unmutedCause(grant, old, now, before, after) ?? joinedCause(grant, givers[0], old, now),
    });
  }
  return newGrants;
}

function setsThatGive(grant: Grant, group: PermissionSetGroup, state: EffectiveState): SetInGroup[] {
  return group.permissionSets.flatMap((reference) => {
    const set = state.permissionSets.get(nameKey(reference.name));
    return set?.grants.has(grant.key) ? [{ reference, set }] : [];
  });
}

/** Rights that only the group lost. When a permission set lost them, they are already counted there. */
function countLostByGroup(old: GroupAccess | undefined, now: GrantMap, after: EffectiveState): number {
  if (!old) return 0;
  const lost = [...notCovered(old.grants, now).values()];
  return lost.filter(({ from, key }) => after.permissionSets.get(nameKey(from))?.grants.has(key)).length;
}

/** The access was in the group before, but a muting permission set took it away. */
function unmutedCause(
  grant: Grant,
  old: GroupAccess | undefined,
  now: GroupAccess,
  before: EffectiveState,
  after: EffectiveState,
): Cause | undefined {
  const mutedBy = old?.muted.get(grant.key)?.mutedBy;
  if (mutedBy === undefined) return undefined;
  const mutingKey = nameKey(mutedBy);
  const isStillUsed = now.group.mutingSets.some(({ name }) => nameKey(name) === mutingKey);
  const mutingSet = after.mutingSets.get(mutingKey) ?? before.mutingSets.get(mutingKey);
  // Either the muting permission set changed, or the group does not use it any more.
  const file = isStillUsed && mutingSet ? mutingSet.file : now.group.file;
  return {
    key: `unmuted ${mutedBy}`,
    text: fill(messages.unmuted, { mutingSet: quoteName(mutedBy) }),
    fix: messages.unmutedFix,
    place: { file, line: null },
  };
}

/** A permission set that gives the access is new in the group, or the group itself is new. */
function joinedCause(
  grant: Grant,
  giver: SetInGroup | undefined,
  old: GroupAccess | undefined,
  now: GroupAccess,
): Cause {
  const name = giver?.reference.name ?? grant.file;
  return {
    key: `joined ${name}`,
    text: fill(old ? messages.setJoined : messages.groupIsNew, { set: quoteName(name) }),
    fix: messages.joinedFix,
    place: { file: now.group.file, line: giver?.reference.line ?? null },
  };
}

/** True for the sets that were in the group before. */
function wasInGroup(old: GroupAccess | undefined): (reference: Reference) => boolean {
  const known = new Set(old?.group.permissionSets.map(({ name }) => nameKey(name)));
  return ({ name }) => known.has(nameKey(name));
}

/**
 * Without this note, nobody sees that the review does not know all access of the groups. It is one
 * note for all groups, because the report shows only a few notes and must not lose the others.
 */
function missingSetsNotes(missingSets: readonly Reference[]): string[] {
  if (missingSets.length === 0) return [];
  const nameByKey = new Map(missingSets.map(({ name }) => [nameKey(name), name]));
  const sets = [...nameByKey.values()].sort(compareText).map(quoteName);
  return [fill(messages.missingSets, { sets: sets.join(", ") })];
}

function newUnknownSets(old: GroupAccess | undefined, now: GroupAccess): Finding[] {
  const isKnown = wasInGroup(old);
  return now.missingSets
    .filter((reference) => !isKnown(reference))
    .map(({ name, line }) =>
      finding({
        rule: "CHK-02",
        file: now.group.file,
        line,
        type: "PermissionSetGroup",
        name: now.group.name,
        access: [fill(CHECKS.messages.accessOfMissingSet, { set: name })],
        reason: CHECKS.rules["CHK-02"].reason,
      }),
    );
}

function missingMutingNote(group: PermissionSetGroup, mutingSet: Reference): string {
  return fill(messages.missingMutingSet, {
    group: quoteName(group.name),
    mutingSet: quoteName(mutingSet.name),
  });
}
