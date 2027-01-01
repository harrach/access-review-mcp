import { problemsIn } from "../load/access.js";
import { fieldsIn } from "../load/classified-fields.js";
import { loadNamespace, withFileNames } from "../load/namespace.js";
import type { AccessState } from "../rules/access/comparison.js";
import { reviewAccess } from "../rules/access/review-access.js";
import { type SensitiveFieldSettings, sensitiveFieldTest } from "../rules/sensitive.js";
import { CHECKS } from "../settings/rules/checks.js";
import { fill } from "../text/fill.js";
import type { Change } from "./change.js";
import { keepOldAccess, stateOf } from "./keep-old-access.js";
import { loadAccessOfBothStates, loadClassifiedFieldsOfBothStates } from "./load-both-states.js";
import { oldVersionNotes, type StepResult } from "./step-result.js";

export interface AccessStepResult extends StepResult {
  /** Number of rights that somebody clearly loses. */
  removedAccess: number;
}

/** Review permission sets, muting, groups and profiles. */
export async function reviewAccessFiles(
  change: Change,
  settings: SensitiveFieldSettings,
): Promise<AccessStepResult> {
  const { old, now } = await loadAccessOfBothStates(change);
  // As for the settings: a change cannot decide with a new namespace which muting set is found.
  const namespace = await loadNamespace(change.before.snapshot);
  const before = stateOf(withFileNames(old, namespace));
  const after = keepOldAccess(stateOf(withFileNames(now, namespace)), before);
  const classified = await loadClassifiedFieldsOfBothStates(change, openFields(after));
  const access = reviewAccess(before, after, sensitiveFieldTest(settings, classified.fields));
  return {
    findings: access.findings,
    notes: [
      ...oldVersionNotes(problemsIn(old)),
      ...access.notes,
      ...missingFromProfilesNotes(access.missingFromProfiles),
    ],
    problems: [...problemsIn(now), ...classified.problems],
    removedAccess: access.removed,
  };
}

/** All fields that somebody can read or edit now. */
function openFields({ permissionSets, profiles }: AccessState): Set<string> {
  const containers = [...permissionSets.values(), ...profiles.values()];
  return fieldsIn(containers.flatMap(({ grants }) => [...grants.values()]));
}

function missingFromProfilesNotes(count: number): string[] {
  if (count === 0) return [];
  return [fill(CHECKS.messages.goneFromProfiles, { count: String(count) })];
}
