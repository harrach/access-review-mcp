import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { UserError } from "./errors.js";

const TIMEOUT_MS = 60_000;
const MAX_LIST_BYTES = 256 * 1024 * 1024;
const MAX_REF_LENGTH = 200;

/** Letters, digits and the few signs that branch, tag and commit names need. No ":", no spaces. */
const REF = /^[\p{L}\p{N}_][\p{L}\p{N}_./@^~+#-]*$/u;

export interface TreeEntry {
  /** Path from the project folder, with "/" as separator. */
  path: string;
  type: "file" | "link" | "submodule";
  /** Object id. Missing for files that are read from disk. */
  id?: string;
  size?: number;
}

export function checkRef(ref: string): string {
  if (ref.length > MAX_REF_LENGTH || !REF.test(ref) || ref.includes("..") || ref.includes("@{")) {
    throw new UserError(
      "That is not a valid Git ref. Use a branch, a tag, a commit, or a form such as HEAD~1. Ranges and paths are not allowed.",
    );
  }
  return ref;
}

/**
 * Find Git in the folders of PATH ourselves. On Windows a program name without a path is searched
 * in the working folder first, so a project that contains its own "git.exe" could run it.
 */
export function findGit(pathVariable = process.env.PATH ?? process.env.Path ?? ""): string {
  const name = process.platform === "win32" ? "git.exe" : "git";
  for (const raw of pathVariable.split(delimiter)) {
    const folder = raw.replace(/^"(.*)"$/, "$1");
    if (!isAbsolute(folder)) continue;
    const candidate = join(folder, name);
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
  }
  throw new UserError("Git was not found. Install Git and make sure it is on the PATH.");
}

function gitEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    // GIT_DIR and similar variables could point Git at another repository.
    if (!key.toUpperCase().startsWith("GIT_")) env[key] = value;
  }
  return {
    ...env,
    LC_ALL: "C",
    GIT_OPTIONAL_LOCKS: "0",
    // A partial clone would otherwise download missing files.
    GIT_NO_LAZY_FETCH: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
  };
}

interface GitOutput {
  code: number | null;
  stdout: Buffer;
}

interface Batch {
  ids: Set<string>;
  bytes: number;
  result: Promise<Map<string, Buffer>>;
}

export class Git {
  private batch: Batch | undefined;

  constructor(
    private readonly folder: string,
    private readonly program = findGit(),
  ) {}

  /** Run Git with a fixed list of arguments. There is no shell. */
  private run(args: readonly string[], input?: string, maxBytes = MAX_LIST_BYTES): Promise<GitOutput> {
    return new Promise((resolve, reject) => {
      // core.fsmonitor can name a program that Git starts by itself, so it is switched off.
      const child = spawn(
        this.program,
        ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", ...args],
        {
          cwd: this.folder,
          env: gitEnvironment(),
          shell: false,
          windowsHide: true,
          stdio: ["pipe", "pipe", "ignore"],
          timeout: TIMEOUT_MS,
        },
      );
      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          tooLarge = true;
          child.kill();
        } else {
          chunks.push(chunk);
        }
      });
      child.on("error", () => reject(new UserError("Git could not be started.")));
      child.on("close", (code, signal) => {
        if (tooLarge) reject(new UserError("The project is too large to review."));
        else if (signal) reject(new UserError("Git took too long and was stopped."));
        else resolve({ code, stdout: Buffer.concat(chunks) });
      });
      // Git may stop before it has read everything; its exit code tells us, not this error.
      child.stdin.on("error", () => {});
      child.stdin.end(input ?? "");
    });
  }

  private async line(args: readonly string[]): Promise<string | undefined> {
    const { code, stdout } = await this.run(args);
    return code === 0 ? stdout.toString("utf8").split("\n")[0]?.trim() || undefined : undefined;
  }

  async checkRepository(): Promise<void> {
    if ((await this.line(["rev-parse", "--is-inside-work-tree"])) !== "true") {
      throw new UserError(
        "The project folder is not a Git working folder that Git can open. If Git says that somebody else owns the folder, see `safe.directory` in the Git documentation.",
      );
    }
  }

  /** Turn a ref into a commit id. Everything after this uses only the id. */
  async commit(ref: string): Promise<string> {
    checkRef(ref);
    const id = await this.line(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]);
    if (!id || !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(id)) {
      throw new UserError(
        "Git does not know that branch, tag or commit in this project. Fetch it first, or check the spelling.",
      );
    }
    return id;
  }

  /** The commit where the two lines of work split. */
  async mergeBase(first: string, second: string): Promise<string> {
    const { code, stdout } = await this.run(["merge-base", "--all", first, second]);
    const ids = stdout.toString("utf8").split("\n").filter(Boolean).sort();
    const id = ids[0];
    if (code !== 0 || !id) {
      throw new UserError(
        "The two commits have no common starting point here. If this is a shallow clone, fetch the full history. You can also set exactBase to true.",
      );
    }
    return id;
  }

  /** All files of a commit, inside the project folder only. */
  async listCommit(commit: string): Promise<TreeEntry[]> {
    const { code, stdout } = await this.run(["ls-tree", "-r", "-z", "-l", commit]);
    if (code !== 0) throw new UserError("Git could not list the files of that commit.");
    const entries: TreeEntry[] = [];
    for (const record of splitNul(stdout)) {
      const match = /^(\d{6}) (\w+) ([0-9a-f]+) +(\S+)\t([\s\S]+)$/.exec(record);
      if (!match) continue;
      const [, mode, , id, size, path] = match as unknown as [string, string, string, string, string, string];
      const entry: TreeEntry = { path, type: entryType(mode), id };
      if (/^\d+$/.test(size)) entry.size = Number(size);
      entries.push(entry);
    }
    return entries;
  }

  /** Files on disk: the ones Git tracks, and new ones that are not ignored. */
  async listDisk(): Promise<TreeEntry[]> {
    const [tracked, fresh] = await Promise.all([
      this.run(["ls-files", "-z", "-s"]),
      this.run(["ls-files", "-z", "--others", "--exclude-standard"]),
    ]);
    if (tracked.code !== 0 || fresh.code !== 0) throw new UserError("Git could not list the files on disk.");
    const entries = new Map<string, TreeEntry>();
    for (const record of splitNul(tracked.stdout)) {
      const match = /^(\d{6}) [0-9a-f]+ \d\t([\s\S]+)$/.exec(record);
      if (match?.[1] && match[2]) entries.set(match[2], { path: match[2], type: entryType(match[1]) });
    }
    for (const path of splitNul(fresh.stdout)) {
      // A trailing "/" is another Git repository inside the project.
      if (path.endsWith("/")) entries.set(path, { path: path.slice(0, -1), type: "submodule" });
      else entries.set(path, { path, type: "file" });
    }
    return [...entries.values()];
  }

  /**
   * Read stored files by id. Requests that come at the same moment share one Git process, because
   * starting a process is slow. The result can contain more files than the caller asked for.
   */
  async readObjects(ids: readonly string[], bytes: number): Promise<ReadonlyMap<string, Buffer>> {
    if (ids.length === 0) return new Map();
    this.batch ??= this.startBatch();
    for (const id of ids) this.batch.ids.add(id);
    this.batch.bytes += bytes;
    return this.batch.result;
  }

  private startBatch(): Batch {
    const batch: Batch = {
      ids: new Set(),
      bytes: 0,
      result: new Promise((resolve) => setImmediate(resolve)).then(() => {
        this.batch = undefined;
        return this.readNow([...batch.ids], batch.bytes);
      }),
    };
    return batch;
  }

  /** Filters from the project are not applied: Git returns the stored bytes. */
  private async readNow(wanted: readonly string[], maxBytes: number): Promise<Map<string, Buffer>> {
    const found = new Map<string, Buffer>();
    const { stdout } = await this.run(
      ["cat-file", "--batch"],
      `${wanted.join("\n")}\n`,
      maxBytes + wanted.length * 128,
    );
    let at = 0;
    while (at < stdout.length) {
      const end = stdout.indexOf(10, at);
      if (end < 0) break;
      const [id, type, size] = stdout.toString("latin1", at, end).split(" ");
      at = end + 1;
      if (!id || type !== "blob" || !size) continue;
      const length = Number(size);
      if (at + length > stdout.length) break;
      found.set(id, stdout.subarray(at, at + length));
      at += length + 1;
    }
    return found;
  }
}

function splitNul(output: Buffer): string[] {
  return output.toString("utf8").split("\0").filter(Boolean);
}

function entryType(mode: string): TreeEntry["type"] {
  if (mode === "120000") return "link";
  if (mode === "160000") return "submodule";
  return "file";
}
