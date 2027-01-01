import { createHash } from "node:crypto";
import type { Snapshot, TreeEntry } from "./snapshot.js";

const SHA256_ID_LENGTH = 64;
const CARRIAGE_RETURN = 13;

/** Which of these paths are new, gone or different. */
export async function changedPaths(
  before: Snapshot,
  after: Snapshot,
  paths: readonly string[],
): Promise<Set<string>> {
  const changed = new Set<string>();
  const unsure: string[] = [];
  for (const path of paths) {
    const isSame = isSameEntry(before.entries.get(path), after.entries.get(path));
    if (isSame === undefined) unsure.push(path);
    else if (!isSame) changed.add(path);
  }
  for (const path of await pathsWithOtherContent(before, after, unsure)) changed.add(path);
  return changed;
}

/** Compare without reading the content. Undefined when that is not possible. */
function isSameEntry(old: TreeEntry | undefined, now: TreeEntry | undefined): boolean | undefined {
  if (!old || !now || old.type !== now.type) return false;
  return old.id && now.id ? old.id === now.id : undefined;
}

/** Files on disk have no Git id, so we compute it. That saves reading the old version of most files. */
async function pathsWithOtherContent(
  before: Snapshot,
  after: Snapshot,
  paths: readonly string[],
): Promise<string[]> {
  if (paths.length === 0) return [];
  const current = await after.raw(paths);
  const unreadable = paths.filter((path) => !Buffer.isBuffer(current.get(path)));
  const otherId = paths.filter((path) => {
    const content = current.get(path);
    return Buffer.isBuffer(content) && !hasObjectId(content, before.entries.get(path)?.id);
  });
  const old = await before.raw(otherId);
  return [...unreadable, ...otherId.filter((path) => !isSameText(old.get(path), current.get(path)))];
}

function hasObjectId(bytes: Buffer, id: string | undefined): boolean {
  if (!id) return false;
  return objectId(bytes, id.length) === id || objectId(withoutCarriageReturns(bytes), id.length) === id;
}

function objectId(bytes: Buffer, idLength: number): string {
  return createHash(idLength === SHA256_ID_LENGTH ? "sha256" : "sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

function isSameText(old: unknown, now: unknown): boolean {
  return (
    Buffer.isBuffer(old) &&
    Buffer.isBuffer(now) &&
    withoutCarriageReturns(old).equals(withoutCarriageReturns(now))
  );
}

/** Windows line ends are not a change. */
function withoutCarriageReturns(bytes: Buffer): Buffer {
  return bytes.includes(CARRIAGE_RETURN)
    ? Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1")
    : bytes;
}
