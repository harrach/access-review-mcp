import { type LoadedAccess, loadAccess, problemsIn } from "../load/access.js";
import { type ClassifiedFields, loadClassifiedFields } from "../load/classified-fields.js";
import type { Loaded, Problem } from "../load/read-files.js";
import { type AccessFile, type FileKind, filesOfKind } from "../metadata/classify.js";
import { nameKey } from "../metadata/names.js";
import { affectedFiles, type Change } from "./change.js";

/**
 * In most changes, nearly all files are the same in both states, and reading XML is the slowest part
 * of a review. So the old state is read first, and then only what can be different now.
 */

const PERMISSION_KINDS: readonly FileKind[] = [
  "permissionSet",
  "permissionSetPart",
  "mutingPermissionSet",
  "permissionSetGroup",
];

/** Load the permission sets, muting, groups and profiles that the review needs. */
export async function loadAccessOfBothStates(
  change: Change,
): Promise<{ old: LoadedAccess; now: LoadedAccess }> {
  const files = neededFiles(change);
  const old = await loadAccess(change.before.snapshot, files.before);
  const isOutdated = outdatedFiles(change, problemsIn(old));
  // One component can have many files. If one of them is outdated, all of them are read again.
  const outdatedNames = new Set(
    [...files.before, ...files.after].filter(isOutdated).map(({ name }) => nameKey(name)),
  );
  const now = await loadAccess(
    change.after.snapshot,
    files.after.filter(({ name }) => outdatedNames.has(nameKey(name))),
  );
  return {
    old,
    now: {
      permissionSets: withUnchanged(now.permissionSets, old.permissionSets, outdatedNames),
      mutingSets: withUnchanged(now.mutingSets, old.mutingSets, outdatedNames),
      groups: withUnchanged(now.groups, old.groups, outdatedNames),
      profiles: withUnchanged(now.profiles, old.profiles, outdatedNames),
    },
  };
}

/** Use both states: a change that removes the classification of a field must not hide the field. */
export async function loadClassifiedFieldsOfBothStates(
  change: Change,
  fields: ReadonlySet<string>,
): Promise<ClassifiedFields> {
  const { before, after } = change;
  const old = await loadClassifiedFields(before.snapshot, before.files, fields);
  const outdated = after.files.filter(outdatedFiles(change, old.problems));
  const now = await loadClassifiedFields(after.snapshot, outdated, fields);
  return { fields: new Set([...old.fields, ...now.fields]), problems: now.problems };
}

function neededFiles(change: Change): { before: AccessFile[]; after: AccessFile[] } {
  const profiles = affectedFiles(change, "profile");
  // Groups connect permission sets with each other, so one change needs all of them.
  const before = filesOfKind(change.before.files, ...PERMISSION_KINDS);
  const after = filesOfKind(change.after.files, ...PERMISSION_KINDS);
  const hasChanged = [...before, ...after].some(({ path }) => change.changedPaths.has(path));
  if (!hasChanged) return profiles;
  return { before: [...before, ...profiles.before], after: [...after, ...profiles.after] };
}

/** Files that are different now, or that could not be read in the old state. */
function outdatedFiles(
  { changedPaths }: Change,
  oldProblems: readonly Problem[],
): (file: AccessFile) => boolean {
  const unread = new Set(oldProblems.map(({ file }) => file));
  return ({ path }) => changedPaths.has(path) || unread.has(path);
}

/** Add the components that were not read again, because they are the same as in the old state. */
function withUnchanged<T>(now: Loaded<T>, old: Loaded<T>, outdatedNames: ReadonlySet<string>): Loaded<T> {
  const unchanged = [...old.items].filter(([key]) => !outdatedNames.has(key));
  return { items: new Map([...unchanged, ...now.items]), problems: now.problems };
}
