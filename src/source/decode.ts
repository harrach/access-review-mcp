import { FileProblem } from "./errors.js";

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileProblem("The file is not valid UTF-8 text.");
  }
}
