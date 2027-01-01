import { constants } from "node:fs";
import { type FileHandle, lstat, open, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "./errors.js";
import type { Content } from "./snapshot.js";

/** Node puts this character in place of bytes that are not valid UTF-8. */
const REPLACEMENT_CHARACTER = "\uFFFD";

/**
 * Read one file. All links in the path are resolved first, and the result must still be inside the
 * project folder. Returns undefined when the file does not exist.
 */
export async function readInside(root: string, path: string, maxBytes: number): Promise<Content | undefined> {
  if (path.includes(REPLACEMENT_CHARACTER)) return new FileProblem(FILE_PROBLEMS.nameNotUtf8);
  const fullPath = join(root, path);
  try {
    if ((await lstat(fullPath)).isSymbolicLink()) return new FileProblem(FILE_PROBLEMS.link);
    const realPath = await realpath(fullPath);
    if (!isInside(root, realPath)) return new FileProblem(FILE_PROBLEMS.outsideProject);
    const file = await open(realPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      return await readOpenFile(file, maxBytes);
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    return new FileProblem(FILE_PROBLEMS.notOpened);
  }
}

/** Never reads more than the size that was checked, even if the file grows at the same time. */
async function readOpenFile(file: FileHandle, maxBytes: number): Promise<Content> {
  const info = await file.stat();
  if (!info.isFile()) return new FileProblem(FILE_PROBLEMS.notNormalFile);
  if (info.size > maxBytes) return new FileProblem(FILE_PROBLEMS.tooLarge);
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
