export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export type Severity = (typeof SEVERITIES)[number];

export interface Rule {
  severity: Severity;
  /** What the rule finds. Also used for the rule list in the README. */
  finds: string;
  fix: string;
}

export const RULES = {
  "SYS-01": {
    severity: "critical",
    finds: "A system permission that gives control over all data, users, code or permissions",
    fix: "Remove it. Give access to the single objects or tasks that people need instead.",
  },
  "SYS-02": {
    severity: "high",
    finds: "Another strong system permission, such as Customize Application or Weekly Data Export",
    fix: "Check that every user of this permission set or profile needs it. If not, remove it.",
  },
  "SYS-03": {
    severity: "low",
    finds: "Any other new system permission",
    fix: "Check that it is part of the planned change.",
  },
  "OBJ-01": {
    severity: "high",
    finds: "View All, Modify All or View All Fields on an object",
    fix: "Use normal read or edit access and open single records with sharing rules.",
  },
  "OBJ-02": {
    severity: "medium",
    finds: "Delete access on an object",
    fix: "Check that these users must delete records. If not, set allowDelete to false.",
  },
  "OBJ-03": {
    severity: "info",
    finds: "Read, create or edit access on an object",
    fix: "Check that it is part of the planned change.",
  },
  "FLD-01": {
    severity: "high",
    finds: "Read or edit access to a sensitive field",
    fix: "Give access only to the people who work with this data, in a separate permission set.",
  },
  "FLD-02": {
    severity: "low",
    finds: "Read or edit access to other fields",
    fix: "Check that it is part of the planned change.",
  },
  "ACC-01": {
    severity: "low",
    finds: "Access to an Apex class, page, flow, custom permission, credential, agent or similar",
    fix: "Check that it is part of the planned change.",
  },
  "GST-01": {
    severity: "critical",
    finds:
      "A guest user (no login) can create, change or delete records, or see all records. Also: a guest user with access to a sensitive field or with a strong system permission",
    fix: "Remove it from the guest profile. If a public form needs it, let a person with security knowledge confirm it.",
  },
  "GST-02": {
    severity: "high",
    finds: "A guest user can read an object, run code, or has another system permission",
    fix: "Check that this must be public. Anyone on the internet can use it.",
  },
  "GST-03": {
    severity: "medium",
    finds: "A guest user can read or edit other fields",
    fix: "Check that the content of these fields may be public.",
  },
  "MUT-01": {
    severity: "info",
    finds: "New access that all permission set groups with this set mute",
    fix: "Nothing to do in the groups. The access is still active if somebody has the permission set directly.",
  },
  "SES-01": {
    severity: "medium",
    finds: "A permission set or group that is now active without activation in the session",
    fix: "Set hasActivationRequired to true again, or confirm that the access may always be active.",
  },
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
  "SHR-01": {
    severity: "critical",
    finds: "A guest sharing rule that is new, wider, or has a different filter",
    fix: "Check every record that the rule opens. Anyone on the internet can read them.",
  },
  "SHR-02": {
    severity: "high",
    finds: "A new or wider sharing rule for all internal, partner or customer portal users",
    fix: "Share with a role or a public group that contains only the people who need the records.",
  },
  "SHR-03": {
    severity: "medium",
    finds: "Another sharing rule that is new, wider, or has a different filter",
    fix: "Check which records the rule opens, and for whom.",
  },
  "APX-01": {
    severity: "high",
    finds: "An Apex class that is now `without sharing`",
    fix: "Use `with sharing`. If the class must see all records, keep it small and write down why.",
  },
  "APX-02": {
    severity: "medium",
    finds: "An Apex class without a sharing declaration, in API version 66.0 or earlier",
    fix: "Add `with sharing`, or `inherited sharing` if the caller must decide.",
  },
  "APX-03": {
    severity: "low",
    finds: "An Apex class without a sharing declaration, in API version 67.0 or later",
    fix: "Add `with sharing`, so that a later version change cannot change the behavior.",
  },
  "CHK-01": {
    severity: "high",
    finds:
      "A file that the server cannot check: broken, too large, with XML that is not permitted, or a symbolic link",
    fix: "Repair the file, or review it by hand.",
  },
  "CHK-02": {
    severity: "medium",
    finds: "A group that now includes a permission set that is not in the project",
    fix: "Retrieve the permission set into the project, or check its access in the org.",
  },
} as const satisfies Record<string, Rule>;

export type RuleId = keyof typeof RULES;

export const RULE_IDS = Object.keys(RULES) as RuleId[];

export interface Finding {
  rule: RuleId;
  severity: Severity;
  file: string;
  line: number | null;
  grantedBy: { type: string; name: string };
  /** The new access, for example "Donation__c: view all, modify all". */
  access: string[];
  /** How many entries `access` had before it was shortened. */
  accessCount: number;
  /** Groups whose members get the same access. */
  alsoThrough: string[];
  reason: string;
  fix: string;
}
