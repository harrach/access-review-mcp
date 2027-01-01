import { CONFIG_FILE } from "../config.js";
import { loadNamespace } from "../load/namespace.js";
import {
  type AccessFile,
  accessFiles,
  classify,
  type FileKind,
  filesOfKind,
  notCheckedType,
} from "../metadata/classify.js";
import { nameKey } from "../metadata/names.js";
import { changedPaths } from "../source/changed-paths.js";
import type { Snapshot } from "../source/snapshot.js";
import { compareText } from "../text/compare.js";
import { cleanPath } from "../text/sanitize.js";

/** One project state with its access files. */
export interface StateFiles {
  snapshot: Snapshot;
  files: readonly AccessFile[];
}

/** Two project states, and the paths that are different. */
export interface Change {
  before: StateFiles;
  after: StateFiles;
  changedPaths: ReadonlySet<string>;
  /** The namespace from before the change: a change cannot decide which files belong together. */
  namespace: string | undefined;
}

/** A changed file that also decides access, but that this version does not read. */
export interface NotCheckedFile {
  type: string;
  file: string;
}

export async function findChange(before: Snapshot, after: Snapshot): Promise<Change> {
  const namespace = await loadNamespace(before);
  const allPaths = new Set([...before.entries.keys(), ...after.entries.keys()]);
  const relevant = [...allPaths].filter(
    (path) => classify(path) || notCheckedType(path) || path === CONFIG_FILE,
  );
  return {
    before: { snapshot: before, files: accessFiles(before.entries.keys(), namespace) },
    after: { snapshot: after, files: accessFiles(after.entries.keys(), namespace) },
    changedPaths: await changedPaths(before, after, relevant),
    namespace,
  };
}

/** All files, in both states, of every component that has at least one changed file. */
export function affectedFiles(
  change: Change,
  ...kinds: readonly FileKind[]
): { before: AccessFile[]; after: AccessFile[] } {
  const before = filesOfKind(change.before.files, ...kinds);
  const after = filesOfKind(change.after.files, ...kinds);
  const changedNames = new Set(
    [...before, ...after]
      .filter(({ path }) => change.changedPaths.has(path))
      .map(({ name }) => nameKey(name)),
  );
  const isAffected = ({ name }: AccessFile) => changedNames.has(nameKey(name));
  return { before: before.filter(isAffected), after: after.filter(isAffected) };
}

export function countChangedAccessFiles({ changedPaths }: Change): number {
  return accessFiles(changedPaths).length;
}

export function notCheckedFiles({ changedPaths }: Change): NotCheckedFile[] {
  return [...changedPaths]
    .flatMap((path) => {
      const type = notCheckedType(path);
      return type ? [{ type, file: cleanPath(path) }] : [];
    })
    .sort((a, b) => compareText(a.type, b.type) || compareText(a.file, b.file));
}
