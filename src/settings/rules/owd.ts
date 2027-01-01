import type { Section } from "./section.js";

/** Org-wide defaults (OWD): the access that all users have to the records of an object. */
export const OWD = {
  rules: {
    "OWD-01": {
      severity: "critical",
      finds: "Wider default access for external users",
      fix: "Set externalSharingModel back, and open single records with sharing rules or sharing sets.",
    },
    "OWD-02": {
      severity: "high",
      finds: "Wider default access for internal users",
      fix: "Set sharingModel back, and open single records with sharing rules.",
    },
    "OWD-03": {
      severity: "medium",
      finds: "Default access that is new and public, or that the server cannot compare",
      fix: "Check the default access of this object by hand.",
    },
  },
  messages: {
    access: "default access for {users}: {value}",
    wider: "The default access for {users} changes from {from} to {to}. It applies to all records.",
    new: "The default access for {users} is {to}, and it was not in the files before. It applies to all records.",
    unclear:
      "The default access for {users} changes from {from} to {to}. The files do not show if that is more or less access.",
    internalUsers: "internal users",
    externalUsers: "external users (sites and portals)",
    notInFiles: "not in the files",
  },
} as const satisfies Section;
