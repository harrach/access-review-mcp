import type { Section } from "./section.js";

/** If a guest user gets access to a sensitive field, the reason of FLD-01 is added. */
export const GUEST_USERS = {
  rules: {
    "GST-01": {
      severity: "critical",
      finds:
        "A guest user (no login) can create, change or delete records, or see all records. Also: a guest user with access to a sensitive field or with a strong system permission",
      reason: "Guest users are not logged in. Anyone on the internet can use this access.",
      fix: "Remove it from the guest profile. If a public form needs it, let a person with security knowledge confirm it.",
    },
    "GST-02": {
      severity: "high",
      finds: "A guest user can read an object, run code, or has another system permission",
      reason: "Guest users are not logged in. Anyone on the internet can use this access.",
      fix: "Check that this must be public. Anyone on the internet can use it.",
    },
    "GST-03": {
      severity: "medium",
      finds: "A guest user can read or edit other fields",
      reason: "Guest users are not logged in. Anyone on the internet can use this access.",
      fix: "Check that the content of these fields may be public.",
    },
  },
  messages: {},
} as const satisfies Section;
