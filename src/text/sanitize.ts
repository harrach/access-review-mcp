import { NAMES } from "../settings/texts/names.js";

/**
 * Text from the project is untrusted: it can hold instructions for the AI that reads our result,
 * or characters that hide or reorder text. Only names and paths ever leave the server, and every
 * one of them goes through this file first. Labels, descriptions and comments are never returned.
 */

const ALLOWED_PUNCTUATION = " _.,:;/&()'+%@#$=~!\\[\\]{}\\-";
const NOT_ALLOWED = new RegExp(`[^\\p{L}\\p{N}\\p{M}${ALLOWED_PUNCTUATION}]`, "gu");
/** Letters by definition, but drawn as nothing. */
const INVISIBLE_LETTERS = /[\u115F\u1160\u3164\uFFA0]/gu;

/** Long enough for "Object.Field" with namespaces. */
const MAX_NAME = 160;
const MAX_PATH = 240;
const MAX_ACCESS = 300;

function clean(text: string, max: number): string {
  const safe = text
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .replace(INVISIBLE_LETTERS, "?")
    .replace(NOT_ALLOWED, "?")
    .trim();
  const chars = [...safe];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : safe;
}

/** A component name, API name or ref. */
export function cleanName(text: string): string {
  return clean(text, MAX_NAME) || NAMES.noName;
}

/** A file path inside the project. */
export function cleanPath(path: string): string {
  return clean(path, MAX_PATH) || NAMES.noName;
}

/** One line about access, for example "Donation__c: view all, modify all". */
export function cleanAccess(text: string): string {
  return clean(text, MAX_ACCESS) || NAMES.noName;
}

/** Put already cleaned text in a Markdown code span. Backticks cannot occur in it. */
export function code(text: string): string {
  return `\`${text}\``;
}

/** A name inside a sentence. In a code span, it cannot become a link or an image. */
export function quoteName(text: string): string {
  return code(cleanName(text));
}

/** A path inside a sentence. */
export function quotePath(path: string): string {
  return code(cleanPath(path));
}
