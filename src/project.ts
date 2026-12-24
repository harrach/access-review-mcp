import { realpath, stat } from "node:fs/promises";
import { DEFAULT_MAX_FILE_MB } from "./config.js";
import { cleanName } from "./report/sanitize.js";
import { UserError } from "./source/errors.js";
import { checkRef, Git } from "./source/git.js";
import { CommitSnapshot, DiskSnapshot, type Snapshot } from "./source/snapshot.js";

export interface State {
  /** The ref that the caller asked for, or "files on disk". */
  name: string;
  /** Full commit id. Null for the files on disk. */
  commit: string | null;
}

export interface Comparison {
  before: Snapshot;
  after: Snapshot;
  base: State;
  head: State;
  /** True when the base is the commit where the two lines of work split. */
  fromSplit: boolean;
}

const ON_DISK = "files on disk";
const START_LIMIT = DEFAULT_MAX_FILE_MB * 1024 * 1024;

/** The one project folder of this server. It is set at the start, and no tool can change it. */
export class Project {
  private constructor(
    readonly root: string,
    private readonly git: Git,
  ) {}

  static async open(folder: string): Promise<Project> {
    let root: string;
    try {
      root = await realpath(folder);
      if (!(await stat(root)).isDirectory()) throw new Error("not a folder");
    } catch {
      throw new UserError("The project folder does not exist.");
    }
    const git = new Git(root);
    await git.checkRepository();
    return new Project(root, git);
  }

  async compare(baseRef = "HEAD", headRef?: string, exactBase = false): Promise<Comparison> {
    checkRef(baseRef);
    if (headRef !== undefined) checkRef(headRef);
    const [base, head] = await Promise.all([this.git.commit(baseRef), this.git.commit(headRef ?? "HEAD")]);
    const start = exactBase ? base : await this.git.mergeBase(base, head);
    const [before, after] = await Promise.all([
      CommitSnapshot.open(this.git, start, START_LIMIT),
      headRef === undefined ? this.disk() : CommitSnapshot.open(this.git, head, START_LIMIT),
    ]);
    return {
      before,
      after,
      base: { name: cleanName(baseRef), commit: start },
      head:
        headRef === undefined ? { name: ON_DISK, commit: null } : { name: cleanName(headRef), commit: head },
      fromSplit: start !== base,
    };
  }

  async at(ref?: string): Promise<{ snapshot: Snapshot; state: State }> {
    if (ref === undefined) return { snapshot: await this.disk(), state: { name: ON_DISK, commit: null } };
    const commit = await this.git.commit(ref);
    return {
      snapshot: await CommitSnapshot.open(this.git, commit, START_LIMIT),
      state: { name: cleanName(ref), commit },
    };
  }

  private disk(): Promise<Snapshot> {
    return DiskSnapshot.open(this.git, this.root, START_LIMIT);
  }
}
