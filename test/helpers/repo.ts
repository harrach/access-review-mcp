import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Files } from "./memory.js";

const IDENTITY = ["-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false"];

/** A real Git repository in a temporary folder. */
export class TestRepo {
  readonly root = realpathSync.native(mkdtempSync(join(tmpdir(), "access-review-")));

  constructor(files: Files = {}) {
    this.git("init", "-q", "-b", "main");
    this.git("config", "core.autocrlf", "false");
    this.commit(files);
  }

  git(...args: string[]): string {
    return execFileSync("git", [...IDENTITY, ...args], {
      cwd: this.root,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  }

  write(files: Files): void {
    for (const [path, text] of Object.entries(files)) {
      const full = join(this.root, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
  }

  remove(path: string): void {
    rmSync(join(this.root, path));
  }

  commit(files: Files = {}): string {
    this.write(files);
    this.git("add", "-A");
    this.git("commit", "-q", "--allow-empty", "-m", "change");
    return this.git("rev-parse", "HEAD");
  }

  delete(): void {
    rmSync(this.root, { recursive: true, force: true, maxRetries: 5 });
  }
}
