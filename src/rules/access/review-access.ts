import type { WhySensitive } from "../sensitive.js";
import {
  type AccessChanges,
  type AccessComparison,
  type AccessState,
  noChanges,
  withGroupAccess,
} from "./comparison.js";
import { reviewGroups } from "./groups.js";
import { gainedByPermissionSets, reviewPermissionSets } from "./permission-sets.js";
import { reviewProfiles } from "./profiles.js";

/** Compare who has which access before and after, with groups and muting taken into account. */
export function reviewAccess(
  before: AccessState,
  after: AccessState,
  isSensitive: WhySensitive,
): AccessChanges {
  const comparison: AccessComparison = {
    before: withGroupAccess(before),
    after: withGroupAccess(after),
    isSensitive,
  };
  const gainedBySet = gainedByPermissionSets(comparison);
  return [
    reviewProfiles(comparison),
    reviewPermissionSets(comparison, gainedBySet),
    reviewGroups(comparison, gainedBySet),
  ].reduce(addChanges, noChanges());
}

function addChanges(total: AccessChanges, part: AccessChanges): AccessChanges {
  return {
    findings: [...total.findings, ...part.findings],
    removed: total.removed + part.removed,
    missingFromProfiles: total.missingFromProfiles + part.missingFromProfiles,
    notes: [...total.notes, ...part.notes],
  };
}
