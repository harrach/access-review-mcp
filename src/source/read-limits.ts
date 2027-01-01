import { UserError } from "./errors.js";

/** Limit for one file when we only ask if it is the same as before. */
export const MAX_RAW_FILE_BYTES = 100 * 1024 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

export const LINK_REASON = "The file is a symbolic link. Links are not followed.";
export const SIZE_REASON = "The file is larger than the size limit.";

/** Stop when the files that are in memory at the same time become too large. */
export function checkTotalBytes(total: number): void {
  if (total > MAX_TOTAL_BYTES) {
    throw new UserError("The access files of this project are too large to review together.");
  }
}
