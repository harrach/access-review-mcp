import { type LoadedAccess, loadAccess, problemsIn } from "../load/access.js";
import { type ClassifiedFields, fieldsIn, loadClassifiedFields } from "../load/classified-fields.js";
import { type FileKind, filesOfKind } from "../metadata/classify.js";
import type { AccessState } from "../rules/access/comparison.js";
import { reviewAccess } from "../rules/access/review-access.js";
import { type SensitiveFieldSettings, sensitiveFieldTest } from "../rules/sensitive.js";
import { CHECKS } from "../rules/settings/checks.js";
import { fill } from "../text/fill.js";
import { affectedFiles, type Change } from "./change.js";
import { keepOldAccess, stateOf } from "./keep-old-access.js";
import { oldVersionNotes, type StepResult } from "./step-result.js";

const PERMISSION_KINDS: readonly FileKind[] = [
  "permissionSet",
  "permissionSetPart",
  "mutingPermissionSet",
  "permissionSetGroup",
];

export interface AccessStepResult extends StepResult {
  /** Number of rights that somebody clearly loses. */
  removedAccess: number;
}

/** Review permission sets, muting, groups and profiles. */
export async function reviewAccessFiles(
  change: Change,
  settings: SensitiveFieldSettings,
): Promise<AccessStepResult> {
  const { old, now } = await loadBothStates(change);
  const before = stateOf(old);
  const after = keepOldAccess(stateOf(now), before);
  const classified = await loadClassification(change, after);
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

async function loadBothStates(change: Change): Promise<{ old: LoadedAccess; now: LoadedAccess }> {
  const profiles = affectedFiles(change, "profile");
  // Groups connect permission sets with each other, so one change needs all of them.
  const permissionFiles = {
    before: filesOfKind(change.before.files, ...PERMISSION_KINDS),
    after: filesOfKind(change.after.files, ...PERMISSION_KINDS),
  };
  const hasChanged = [...permissionFiles.before, ...permissionFiles.after].some(({ path }) =>
    change.changedPaths.has(path),
  );
  const filesOf = (state: "before" | "after") => [
    ...(hasChanged ? permissionFiles[state] : []),
    ...profiles[state],
  ];
  const [old, now] = await Promise.all([
    loadAccess(change.before.snapshot, filesOf("before")),
    loadAccess(change.after.snapshot, filesOf("after")),
  ]);
  return { old, now };
}

/** Use both states: a change that removes the classification of a field must not hide the field. */
async function loadClassification({ before, after }: Change, access: AccessState): Promise<ClassifiedFields> {
  const containers = [...access.permissionSets.values(), ...access.profiles.values()];
  const fields = fieldsIn(containers.flatMap(({ grants }) => [...grants.values()]));
  const [old, now] = await Promise.all([
    loadClassifiedFields(before.snapshot, before.files, fields),
    loadClassifiedFields(after.snapshot, after.files, fields),
  ]);
  return { fields: new Set([...old.fields, ...now.fields]), problems: now.problems };
}

function missingFromProfilesNotes(count: number): string[] {
  if (count === 0) return [];
  return [fill(CHECKS.messages.goneFromProfiles, { count: String(count) })];
}
