import { constants } from "node:fs";
import { type FileHandle, lstat, open, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { FileProblem } from "./errors.js";
import { LINK_REASON, SIZE_REASON } from "./read-limits.js";
import type { Content } from "./snapshot.js";

/** Node puts this character in place of bytes that are not valid UTF-8. */
const REPLACEMENT_CHARACTER = "\uFFFD";

/**
 * Read one file. All links in the path are resolved first, and the result must still be inside the
 * project folder. Returns undefined when the file does not exist.
 */
export async function readInside(root: string, path: string, maxBytes: number): Promise<Content | undefined> {
  if (path.includes(REPLACEMENT_CHARACTER)) return new FileProblem("The file name is not valid UTF-8.");
  const fullPath = join(root, path);
  try {
    if ((await lstat(fullPath)).isSymbolicLink()) return new FileProblem(LINK_REASON);
    const realPath = await realpath(fullPath);
    if (!isInside(root, realPath)) return new FileProblem("The file is outside the project folder.");
    const file = await open(realPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      return await readOpenFile(file, maxBytes);
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    return new FileProblem("The file could not be opened.");
  }
}

/** Never reads more than the size that was checked, even if the file grows at the same time. */
async function readOpenFile(file: FileHandle, maxBytes: number): Promise<Content> {
  const info = await file.stat();
  if (!info.isFile()) return new FileProblem("This is not a normal file.");
  if (info.size > maxBytes) return new FileProblem(SIZE_REASON);
  const buffer = Buffer.alloc(info.size);
  let filled = 0;
  while (filled < buffer.length) {
    const { bytesRead } = await file.read(buffer, filled, buffer.length - filled, filled);
    if (bytesRead === 0) break;
    filled += bytesRead;
  }
  return buffer.subarray(0, filled);
}

function isInside(root: string, path: string): boolean {
  const way = relative(root, path);
  return way !== "" && way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}
