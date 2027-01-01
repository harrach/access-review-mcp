import { FileProblem } from "./errors.js";
import type { Git } from "./git.js";
import type { GitObjects } from "./git-objects.js";
import { checkTotalBytes, LINK_REASON, MAX_RAW_FILE_BYTES, SIZE_REASON } from "./read-limits.js";
import { type Content, entriesByPath, type Snapshot, type TreeEntry } from "./snapshot.js";

const MISSING_REASON = "Git does not have the content of this file here.";

interface StoredFile {
  path: string;
  id: string;
  size: number;
}

interface ReadOptions {
  maxBytes: number;
  /** Return a link as its target. Otherwise a link is a problem. */
  linksAsText: boolean;
}

/** The files of one commit, read from the Git database and not from disk. */
export class CommitSnapshot implements Snapshot {
  readonly entries: ReadonlyMap<string, TreeEntry>;

  private constructor(
    private readonly objects: GitObjects,
    entries: readonly TreeEntry[],
    public maxFileBytes: number,
  ) {
    this.entries = entriesByPath(entries);
  }

  static async open(git: Git, commit: string, maxFileBytes: number): Promise<CommitSnapshot> {
    return new CommitSnapshot(git.objects, await git.listCommit(commit), maxFileBytes);
  }

  read(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, { maxBytes: this.maxFileBytes, linksAsText: false });
  }

  raw(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, { maxBytes: MAX_RAW_FILE_BYTES, linksAsText: true });
  }

  private async load(paths: readonly string[], options: ReadOptions): Promise<Map<string, Content>> {
    const result = new Map<string, Content>();
    const readable: StoredFile[] = [];
    for (const path of paths) {
      const entry = this.entries.get(path);
      if (!entry || entry.type === "submodule") continue;
      const file = storedFile(entry, options);
      if (file instanceof FileProblem) result.set(path, file);
      else readable.push(file);
    }

    const totalBytes = readable.reduce((total, { size }) => total + size, 0);
    checkTotalBytes(totalBytes);
    const contents = await this.objects.read(
      readable.map(({ id }) => id),
      totalBytes,
    );
    for (const { path, id } of readable) {
      result.set(path, contents.get(id) ?? new FileProblem(MISSING_REASON));
    }
    return result;
  }
}

/** Check from the list of files alone if we may read a file. */
function storedFile(
  { path, type, id, size }: TreeEntry,
  { maxBytes, linksAsText }: ReadOptions,
): StoredFile | FileProblem {
  if (type === "link" && !linksAsText) return new FileProblem(LINK_REASON);
  if (size === undefined || !id) return new FileProblem(MISSING_REASON);
  if (size > maxBytes) return new FileProblem(SIZE_REASON);
  return { path, id, size };
}
