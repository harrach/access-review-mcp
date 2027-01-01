import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { UserError } from "./errors.js";

const TIMEOUT_MS = 60_000;
const MAX_LIST_BYTES = 256 * 1024 * 1024;

/** core.fsmonitor can name a program that Git starts by itself, so it is switched off. */
const SAFE_SETTINGS = ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false"];

export interface GitOutput {
  code: number | null;
  stdout: Buffer;
}

/** Starts Git in one folder, in a way that the project in that folder cannot change. */
export class GitProgram {
  private readonly program = findGit();

  constructor(private readonly folder: string) {}

  /** Run Git with a fixed list of arguments. There is no shell. */
  run(
    args: readonly string[],
    { input = "", maxOutputBytes = MAX_LIST_BYTES }: { input?: string; maxOutputBytes?: number } = {},
  ): Promise<GitOutput> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.program, [...SAFE_SETTINGS, ...args], {
        cwd: this.folder,
        env: gitEnvironment(),
        shell: false,
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
        timeout: TIMEOUT_MS,
      });
      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxOutputBytes) {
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
      child.stdin.end(input);
    });
  }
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
  // GIT_DIR and similar variables could point Git at another repository.
  const withoutGitSettings = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("GIT_")),
  );
  return {
    ...withoutGitSettings,
    LC_ALL: "C",
    GIT_OPTIONAL_LOCKS: "0",
    // A partial clone would otherwise download missing files.
    GIT_NO_LAZY_FETCH: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
  };
}
