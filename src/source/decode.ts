import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "./errors.js";

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileProblem(FILE_PROBLEMS.textNotUtf8);
  }
}
