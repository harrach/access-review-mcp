import { readlink } from "node:fs/promises";
import { join } from "node:path";
import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "./errors.js";
import type { Git } from "./git.js";
import { readInside } from "./read-inside.js";
import { checkTotalBytes, MAX_RAW_FILE_BYTES } from "./read-limits.js";
import { type Content, entriesByPath, type Snapshot, type TreeEntry } from "./snapshot.js";

const PARALLEL_READS = 16;

/** The files on disk now, also the ones that are not committed. */
export class DiskSnapshot implements Snapshot {
  readonly entries: ReadonlyMap<string, TreeEntry>;

  private constructor(
    /** Real path of the project folder, with all links resolved. */
    private readonly root: string,
    entries: readonly TreeEntry[],
    public maxFileBytes: number,
  ) {
    this.entries = entriesByPath(entries);
  }

  static async open(git: Git, root: string, maxFileBytes: number): Promise<DiskSnapshot> {
    return new DiskSnapshot(root, await git.listDisk(), maxFileBytes);
  }

  read(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, async (path) => {
      // Git may write a link as a normal file with the target as its text, for example on Windows.
      if (this.entries.get(path)?.type === "link") return new FileProblem(FILE_PROBLEMS.link);
      return readInside(this.root, path, this.maxFileBytes);
    });
  }

  raw(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(
      paths,
      async (path) => (await linkTarget(this.root, path)) ?? readInside(this.root, path, MAX_RAW_FILE_BYTES),
    );
  }

  private async load(
    paths: readonly string[],
    readOne: (path: string) => Promise<Content | undefined>,
  ): Promise<Map<string, Content>> {
    const result = new Map<string, Content>();
    // All workers take paths from the same iterator, so each path is read once.
    const queue = paths.filter((path) => this.isFileOrLink(path)).values();
    let totalBytes = 0;
    const work = async () => {
      for (const path of queue) {
        const content = await readOne(path);
        if (content === undefined) continue;
        if (Buffer.isBuffer(content)) {
          totalBytes += content.length;
          checkTotalBytes(totalBytes);
        }
        result.set(path, content);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_READS }, work));
    return result;
  }

  private isFileOrLink(path: string): boolean {
    const entry = this.entries.get(path);
    return entry !== undefined && entry.type !== "submodule";
  }
}

/** The text of a symbolic link, without following it. */
async function linkTarget(root: string, path: string): Promise<Buffer | undefined> {
  try {
    return Buffer.from((await readlink(join(root, path))).replaceAll("\\", "/"));
  } catch {
    return undefined;
  }
}
