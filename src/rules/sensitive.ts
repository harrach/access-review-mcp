import { nameKey } from "../metadata/names.js";

/** What the project itself says about its fields, with * for any characters. */
export interface SensitiveFieldSettings {
  sensitiveFields: readonly string[];
  notSensitiveFields: readonly string[];
}

/**
 * Words that make a field name sensitive. They are compared with whole words of the name, so
 * "ssn" does not match "BusinessName__c".
 */
const SENSITIVE_WORDS = [
  "asylum",
  "bank account",
  "bank details",
  "birth date",
  "birthdate",
  "credit card",
  "criminal record",
  "date of birth",
  "diagnosis",
  "disability",
  "dob",
  "ethnicity",
  "health",
  "iban",
  "immigration",
  "medical",
  "national id",
  "passport",
  "password",
  "religion",
  "salary",
  "social security",
  "ssn",
  "tax id",
];

function wordsOf(field: string): string {
  const name = (field.split(".").at(-1) ?? field).replace(/__\w{1,3}$/, "");
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
  return ` ${words} `;
}

/** Compare without a regular expression: a pattern with many "*" would make one very slow. */
export function matchesPattern(pattern: string, text: string): boolean {
  const [start = "", ...rest] = pattern.toLowerCase().split("*");
  const value = text.toLowerCase();
  const end = rest.pop();
  if (end === undefined) return value === start;
  if (!value.startsWith(start)) return false;
  let at = start.length;
  for (const part of rest) {
    const found = value.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return value.length - end.length >= at && value.endsWith(end);
}

function matcher(patterns: readonly string[]): (field: string) => boolean {
  return (field) => patterns.some((pattern) => matchesPattern(pattern, field));
}

/** Says why a field is sensitive. Undefined when it is not. */
export type WhySensitive = (field: string) => string | undefined;

/** Decide which fields are sensitive: the project's list, the field's own classification, the built-in words. */
export function sensitiveFieldTest(
  settings: SensitiveFieldSettings,
  classified: ReadonlySet<string>,
): WhySensitive {
  const listed = matcher(settings.sensitiveFields);
  const excluded = matcher(settings.notSensitiveFields);
  return (field) => {
    if (listed(field)) return "your settings list it";
    if (excluded(field)) return undefined;
    if (classified.has(nameKey(field))) return "its own data classification says so";
    const words = wordsOf(field);
    return SENSITIVE_WORDS.some((entry) => words.includes(` ${entry} `)) ? "its name suggests it" : undefined;
  };
}
