import { realpath, stat } from "node:fs/promises";
import { DEFAULT_MAX_FILE_BYTES } from "./config.js";
import { NAMES } from "./settings/texts/names.js";
import { CommitSnapshot } from "./source/commit-snapshot.js";
import { DiskSnapshot } from "./source/disk-snapshot.js";
import { UserError } from "./source/errors.js";
import { checkRef, Git } from "./source/git.js";
import type { Snapshot } from "./source/snapshot.js";
import { cleanName } from "./text/sanitize.js";

export interface State {
  /** The ref that the caller asked for, or "files on disk". */
  name: string;
  /** Full commit id. Null for the files on disk. */
  commit: string | null;
}

export interface ProjectState {
  snapshot: Snapshot;
  state: State;
}

/** The two states of a comparison, without their files. */
export interface ComparedStates {
  base: State;
  head: State;
  /** True when the base is the commit where the two lines of work split. */
  fromSplit: boolean;
}

export interface Comparison {
  before: Snapshot;
  after: Snapshot;
  compared: ComparedStates;
}

/** The one project folder of this server. It is set at the start, and no tool can change it. */
export class Project {
  private constructor(
    readonly root: string,
    private readonly git: Git,
  ) {}

  static async open(folder: string): Promise<Project> {
    const root = await realFolder(folder);
    const git = new Git(root);
    await git.checkRepository();
    return new Project(root, git);
  }

  /** Without a head, compare with the files on disk. */
  async compare(baseRef = "HEAD", headRef?: string, exactBase = false): Promise<Comparison> {
    checkRef(baseRef);
    if (headRef !== undefined) checkRef(headRef);
    const [base, head] = await Promise.all([this.git.commit(baseRef), this.git.commit(headRef ?? "HEAD")]);
    const start = exactBase ? base : await this.git.mergeBase(base, head);
    const [before, after] = await Promise.all([
      this.atCommit(baseRef, start),
      headRef === undefined ? this.onDisk() : this.atCommit(headRef, head),
    ]);
    return {
      before: before.snapshot,
      after: after.snapshot,
      compared: { base: before.state, head: after.state, fromSplit: start !== base },
    };
  }

  /** Without a ref, use the files on disk. */
  async at(ref?: string): Promise<ProjectState> {
    return ref === undefined ? this.onDisk() : this.atCommit(ref, await this.git.commit(ref));
  }

  private async atCommit(ref: string, commit: string): Promise<ProjectState> {
    const snapshot = await CommitSnapshot.open(this.git, commit, DEFAULT_MAX_FILE_BYTES);
    return { snapshot, state: { name: cleanName(ref), commit } };
  }

  private async onDisk(): Promise<ProjectState> {
    const snapshot = await DiskSnapshot.open(this.git, this.root, DEFAULT_MAX_FILE_BYTES);
    return { snapshot, state: { name: NAMES.filesOnDisk, commit: null } };
  }
}

async function realFolder(folder: string): Promise<string> {
  try {
    const root = await realpath(folder);
    if ((await stat(root)).isDirectory()) return root;
  } catch {
    // The same answer as for a file: there is no such folder.
  }
  throw new UserError("The project folder does not exist.");
}
