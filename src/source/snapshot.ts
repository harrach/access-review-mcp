import type { FileProblem } from "./errors.js";

export type Content = Buffer | FileProblem;

/** One entry in the list of files of a project state. */
export interface TreeEntry {
  /** Path from the project folder, with "/" as separator. */
  path: string;
  type: "file" | "link" | "submodule";
  /** Object id. Missing for files that are read from disk. */
  id?: string;
  size?: number;
}

/** The files of the project at one moment: a commit, or the files on disk now. */
export interface Snapshot {
  entries: ReadonlyMap<string, TreeEntry>;
  /** Larger files are not read. */
  maxFileBytes: number;
  /** Paths that do not exist are left out of the result. */
  read(paths: readonly string[]): Promise<Map<string, Content>>;
  /** Content only for the question "is it the same?": also large files, and links as their target. */
  raw(paths: readonly string[]): Promise<Map<string, Content>>;
}

export function entriesByPath(entries: readonly TreeEntry[]): Map<string, TreeEntry> {
  return new Map(entries.map((entry) => [entry.path, entry]));
}
