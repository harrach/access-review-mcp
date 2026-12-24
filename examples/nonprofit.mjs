import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FILES = fileURLToPath(new URL("./nonprofit/", import.meta.url));

/** Fixed values, so that the commit ids are the same on every computer. */
const IDENTITY = {
  GIT_AUTHOR_NAME: "Tall Pines",
  GIT_AUTHOR_EMAIL: "it@example.org",
  GIT_AUTHOR_DATE: "2026-01-01T09:00:00Z",
  GIT_COMMITTER_NAME: "Tall Pines",
  GIT_COMMITTER_EMAIL: "it@example.org",
  GIT_COMMITTER_DATE: "2026-01-01T09:00:00Z",
};

/**
 * Make a temporary Git repository of the example: branch "main" is the project before the change,
 * and branch "feature/kitchen-team" is the change.
 */
export function createExampleRepository() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "tall-pines-")));
  /** @param {string[]} args */
  const git = (...args) =>
    execFileSync(
      "git",
      ["-c", "core.autocrlf=false", "-c", "core.fileMode=false", "-c", "commit.gpgsign=false", ...args],
      {
        cwd: root,
        env: { ...process.env, ...IDENTITY },
        stdio: "pipe",
      },
    );
  git("init", "-q", "-b", "main");
  cpSync(join(FILES, "before"), root, { recursive: true });
  git("add", "-A");
  git("commit", "-q", "-m", "Project before the change");
  git("switch", "-q", "-c", "feature/kitchen-team");
  cpSync(join(FILES, "after"), root, { recursive: true });
  git("add", "-A");
  git("commit", "-q", "-m", "Give the kitchen team what it needs");
  return { root, remove: () => rmSync(root, { recursive: true, force: true, maxRetries: 5 }) };
}
