import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readlink, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { UserError } from "./errors.js";
import type { Git, TreeEntry } from "./git.js";
import { FileProblem } from "./xml.js";

export type Content = Buffer | FileProblem;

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

const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const MAX_RAW_FILE_BYTES = 100 * 1024 * 1024;
const PARALLEL_READS = 16;

const LINK_PROBLEM = "The file is a symbolic link. Links are not followed.";
const SIZE_PROBLEM = "The file is larger than the size limit.";
const OUTSIDE_PROBLEM = "The file is outside the project folder.";

function byPath(entries: readonly TreeEntry[]): Map<string, TreeEntry> {
  return new Map(entries.map((entry) => [entry.path, entry]));
}

function tooMuch(): never {
  throw new UserError("The access files of this project are too large to review together.");
}

export class CommitSnapshot implements Snapshot {
  readonly entries: ReadonlyMap<string, TreeEntry>;

  private constructor(
    private readonly git: Git,
    entries: TreeEntry[],
    public maxFileBytes: number,
  ) {
    this.entries = byPath(entries);
  }

  static async open(git: Git, commit: string, maxFileBytes: number): Promise<CommitSnapshot> {
    return new CommitSnapshot(git, await git.listCommit(commit), maxFileBytes);
  }

  read(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, this.maxFileBytes, false);
  }

  raw(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, MAX_RAW_FILE_BYTES, true);
  }

  private async load(
    paths: readonly string[],
    maxBytes: number,
    linksAsText: boolean,
  ): Promise<Map<string, Content>> {
    const result = new Map<string, Content>();
    const ids = new Map<string, string>();
    let total = 0;
    for (const path of paths) {
      const entry = this.entries.get(path);
      if (!entry || entry.type === "submodule") continue;
      if (entry.type === "link" && !linksAsText) result.set(path, new FileProblem(LINK_PROBLEM));
      else if (entry.size === undefined || !entry.id)
        result.set(path, new FileProblem("Git does not have the content of this file here."));
      else if (entry.size > maxBytes) result.set(path, new FileProblem(SIZE_PROBLEM));
      else {
        ids.set(path, entry.id);
        total += entry.size;
      }
    }
    if (total > MAX_TOTAL_BYTES) tooMuch();
    const objects = await this.git.readObjects([...ids.values()], total);
    for (const [path, id] of ids) {
      result.set(
        path,
        objects.get(id) ?? new FileProblem("Git does not have the content of this file here."),
      );
    }
    return result;
  }
}

export class DiskSnapshot implements Snapshot {
  readonly entries: ReadonlyMap<string, TreeEntry>;

  private constructor(
    /** Real path of the project folder, with all links resolved. */
    private readonly root: string,
    entries: TreeEntry[],
    public maxFileBytes: number,
  ) {
    this.entries = byPath(entries);
  }

  static async open(git: Git, root: string, maxFileBytes: number): Promise<DiskSnapshot> {
    return new DiskSnapshot(root, await git.listDisk(), maxFileBytes);
  }

  read(paths: readonly string[]): Promise<Map<string, Content>> {
    return this.load(paths, async (path) => {
      // Git may write a link as a normal file with the target as its text, for example on Windows.
      if (this.entries.get(path)?.type === "link") return new FileProblem(LINK_PROBLEM);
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
    let total = 0;
    const queue = paths.filter(
      (path) => this.entries.has(path) && this.entries.get(path)?.type !== "submodule",
    );
    let next = 0;
    const worker = async () => {
      while (next < queue.length) {
        const path = queue[next++] as string;
        const content = await readOne(path);
        if (content === undefined) continue;
        if (Buffer.isBuffer(content)) {
          total += content.length;
          if (total > MAX_TOTAL_BYTES) tooMuch();
        }
        result.set(path, content);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_READS }, worker));
    return result;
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

/**
 * Read one file. All links in the path are resolved first, and the result must still be inside the
 * project folder. Returns undefined when the file does not exist.
 */
export async function readInside(root: string, path: string, maxBytes: number): Promise<Content | undefined> {
  if (path.includes("\uFFFD")) return new FileProblem("The file name is not valid UTF-8.");
  const full = join(root, path);
  try {
    if ((await lstat(full)).isSymbolicLink()) return new FileProblem(LINK_PROBLEM);
    const real = await realpath(full);
    if (!isInside(root, real)) return new FileProblem(OUTSIDE_PROBLEM);
    const file = await open(real, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await file.stat();
      if (!info.isFile()) return new FileProblem("This is not a normal file.");
      if (info.size > maxBytes) return new FileProblem(SIZE_PROBLEM);
      const buffer = Buffer.alloc(info.size);
      let filled = 0;
      while (filled < buffer.length) {
        const { bytesRead } = await file.read(buffer, filled, buffer.length - filled, filled);
        if (bytesRead === 0) break;
        filled += bytesRead;
      }
      return buffer.subarray(0, filled);
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    return new FileProblem("The file could not be opened.");
  }
}

export function isInside(root: string, path: string): boolean {
  const way = relative(root, path);
  return way !== "" && way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/** Windows line ends are not a change. */
function withoutCarriageReturns(bytes: Buffer): Buffer {
  return bytes.includes(13)
    ? Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1")
    : bytes;
}

function objectId(bytes: Buffer, idLength: number): string {
  return createHash(idLength === 64 ? "sha256" : "sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

/** Which of these paths are new, gone or different. */
export async function changedPaths(
  before: Snapshot,
  after: Snapshot,
  paths: readonly string[],
): Promise<Set<string>> {
  const changed = new Set<string>();
  const unsure: string[] = [];
  for (const path of paths) {
    const old = before.entries.get(path);
    const now = after.entries.get(path);
    if (!old || !now || old.type !== now.type) changed.add(path);
    else if (old.id && now.id) {
      if (old.id !== now.id) changed.add(path);
    } else unsure.push(path);
  }
  if (unsure.length === 0) return changed;

  // Files on disk have no Git id, so we compute it. That saves reading the old version of most files.
  const current = await after.raw(unsure);
  const different: string[] = [];
  for (const path of unsure) {
    const content = current.get(path);
    if (!Buffer.isBuffer(content)) {
      changed.add(path);
      continue;
    }
    const id = before.entries.get(path)?.id;
    if (
      id &&
      (objectId(content, id.length) === id || objectId(withoutCarriageReturns(content), id.length) === id)
    )
      continue;
    different.push(path);
  }
  const old = await before.raw(different);
  for (const path of different) {
    const was = old.get(path);
    const is = current.get(path);
    if (
      Buffer.isBuffer(was) &&
      Buffer.isBuffer(is) &&
      withoutCarriageReturns(was).equals(withoutCarriageReturns(is))
    )
      continue;
    changed.add(path);
  }
  return changed;
}
