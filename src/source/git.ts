import { UserError } from "./errors.js";
import { GitObjects } from "./git-objects.js";
import { GitProgram } from "./git-program.js";
import type { TreeEntry } from "./snapshot.js";

const MAX_REF_LENGTH = 200;

/** Letters, digits and the few signs that branch, tag and commit names need. No ":", no spaces. */
const REF = /^[\p{L}\p{N}_][\p{L}\p{N}_./@^~+#-]*$/u;

/** SHA-1 or SHA-256. */
const COMMIT_ID = /^([0-9a-f]{40}|[0-9a-f]{64})$/;

export function checkRef(ref: string): string {
  if (ref.length > MAX_REF_LENGTH || !REF.test(ref) || ref.includes("..") || ref.includes("@{")) {
    throw new UserError(
      "That is not a valid Git ref. Use a branch, a tag, a commit, or a form such as HEAD~1. Ranges and paths are not allowed.",
    );
  }
  return ref;
}

/** Questions about the commits and files of one project folder. */
export class Git {
  readonly objects: GitObjects;
  private readonly program: GitProgram;

  constructor(folder: string) {
    this.program = new GitProgram(folder);
    this.objects = new GitObjects(this.program);
  }

  async checkRepository(): Promise<void> {
    if ((await this.firstLine(["rev-parse", "--is-inside-work-tree"])) !== "true") {
      throw new UserError(
        "The project folder is not a Git working folder that Git can open. If Git says that somebody else owns the folder, see `safe.directory` in the Git documentation.",
      );
    }
  }

  /** Turn a ref into a commit id. Everything after this uses only the id. */
  async commit(ref: string): Promise<string> {
    checkRef(ref);
    const id = await this.firstLine([
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `${ref}^{commit}`,
    ]);
    if (!id || !COMMIT_ID.test(id)) {
      throw new UserError(
        "Git does not know that branch, tag or commit in this project. Fetch it first, or check the spelling.",
      );
    }
    return id;
  }

  /** The commit where the two lines of work split. */
  async mergeBase(first: string, second: string): Promise<string> {
    const { code, stdout } = await this.program.run(["merge-base", "--all", first, second]);
    // There can be more than one. Always take the same one.
    const [id] = stdout.toString("utf8").split("\n").filter(Boolean).sort();
    if (code !== 0 || !id) {
      throw new UserError(
        "The two commits have no common starting point here. If this is a shallow clone, fetch the full history. You can also set exactBase to true.",
      );
    }
    return id;
  }

  /** All files of a commit, inside the project folder only. */
  async listCommit(commit: string): Promise<TreeEntry[]> {
    const { code, stdout } = await this.program.run(["ls-tree", "-r", "-z", "-l", commit]);
    if (code !== 0) throw new UserError("Git could not list the files of that commit.");
    return splitNul(stdout).flatMap((record) => commitEntry(record) ?? []);
  }

  /** Files on disk: the ones Git tracks, and new ones that are not ignored. */
  async listDisk(): Promise<TreeEntry[]> {
    const [tracked, untracked] = await Promise.all([
      this.program.run(["ls-files", "-z", "-s"]),
      this.program.run(["ls-files", "-z", "--others", "--exclude-standard"]),
    ]);
    if (tracked.code !== 0 || untracked.code !== 0) {
      throw new UserError("Git could not list the files on disk.");
    }
    return [
      ...splitNul(tracked.stdout).flatMap((record) => trackedEntry(record) ?? []),
      ...splitNul(untracked.stdout).map(untrackedEntry),
    ];
  }

  private async firstLine(args: readonly string[]): Promise<string | undefined> {
    const { code, stdout } = await this.program.run(args);
    return code === 0 ? stdout.toString("utf8").split("\n")[0]?.trim() || undefined : undefined;
  }
}

function splitNul(output: Buffer): string[] {
  return output.toString("utf8").split("\0").filter(Boolean);
}

/** One record of "ls-tree -l": "<mode> <type> <id> <size>", a tab and the path. */
function commitEntry(record: string): TreeEntry | undefined {
  const match = /^(?<mode>\d{6}) \w+ (?<id>[0-9a-f]+) +(?<size>\S+)\t(?<path>[\s\S]+)$/.exec(record);
  if (!match?.groups) return undefined;
  const { mode, id, size, path } = match.groups as Record<"mode" | "id" | "size" | "path", string>;
  const entry: TreeEntry = { path, type: entryType(mode), id };
  return /^\d+$/.test(size) ? { ...entry, size: Number(size) } : entry;
}

/** One record of "ls-files -s": "<mode> <id> <stage>", a tab and the path. */
function trackedEntry(record: string): TreeEntry | undefined {
  const match = /^(?<mode>\d{6}) [0-9a-f]+ \d\t(?<path>[\s\S]+)$/.exec(record);
  if (!match?.groups) return undefined;
  const { mode, path } = match.groups as Record<"mode" | "path", string>;
  return { path, type: entryType(mode) };
}

/** A trailing "/" is another Git repository inside the project. */
function untrackedEntry(path: string): TreeEntry {
  return path.endsWith("/") ? { path: path.slice(0, -1), type: "submodule" } : { path, type: "file" };
}

function entryType(mode: string): TreeEntry["type"] {
  if (mode === "120000") return "link";
  if (mode === "160000") return "submodule";
  return "file";
}
