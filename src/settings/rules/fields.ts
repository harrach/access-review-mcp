import type { Section } from "./section.js";

export const FIELDS = {
  rules: {
    "FLD-01": {
      severity: "high",
      finds: "Read or edit access to a sensitive field",
      reason: "The field is sensitive: {why}.",
      fix: "Give access only to the people who work with this data, in a separate permission set.",
    },
    "FLD-02": {
      severity: "low",
      finds: "Read or edit access to other fields",
      reason: "This access is new.",
      fix: "Check that it is part of the planned change.",
    },
  },
  messages: {
    listedInProject: "your settings list it",
    classified: "its own data classification says so",
    sensitiveName: "its name suggests it",
  },
} as const satisfies Section;

/**
 * Words that make a field name sensitive. They are compared with whole words of the name, so
 * "ssn" does not match "BusinessName__c". Write them in lowercase.
 */
export const SENSITIVE_WORDS = [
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
] as const;
