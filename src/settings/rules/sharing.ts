import type { Section } from "./section.js";

/** The reason of a rule comes after the message that says what changed. */
export const SHARING = {
  rules: {
    "SHR-01": {
      severity: "critical",
      finds: "A guest sharing rule that is new, wider, or has a different filter",
      reason: "It opens records to people who are not logged in.",
      fix: "Check every record that the rule opens. Anyone on the internet can read them.",
    },
    "SHR-02": {
      severity: "high",
      finds: "A new or wider sharing rule for all internal, partner or customer portal users",
      reason: "It opens records to a complete type of user, not to a team.",
      fix: "Share with a role or a public group that contains only the people who need the records.",
    },
    "SHR-03": {
      severity: "medium",
      finds: "Another sharing rule that is new, wider, or has a different filter",
      fix: "Check which records the rule opens, and for whom.",
    },
  },
  messages: {
    access: "{object}: {level} for {audience}",
    accountAccess: "{target} of the account: {level}",
    unknownAudience: "unknown",
    new: "The sharing rule is new.",
    level: "The access level changes from {from} to {to}.",
    accountLevel: "The {target} access of the account rule changes from {from} to {to}.",
    audience: "The rule is now shared with {audience}.",
    switchedOn: "{setting} is now on, so the rule covers more records.",
    owners: "The rule now covers the records of other owners.",
    widerFilter: "The filter has fewer conditions, so the rule covers more records.",
    otherFilter: "The filter is different. The files do not show if the rule covers more or fewer records.",
    lowerRoles: "Roles below the chosen role can include site and portal users.",
  },
} as const satisfies Section;

/** Audiences that contain a complete type of user (SHR-02). Names are from the Metadata API. */
export const ALL_USERS_OF_A_TYPE = ["allInternalUsers", "allPartnerUsers", "allCustomerPortalUsers"] as const;
