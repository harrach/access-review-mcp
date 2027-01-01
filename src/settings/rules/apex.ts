import type { Section } from "./section.js";

/** The reason of a rule comes after the message that says what changed. */
export const APEX = {
  rules: {
    "APX-01": {
      severity: "high",
      finds: "An Apex class that is now `without sharing`",
      reason: "Its code can reach records that the user is not allowed to see.",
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
      reason: "In this API version it runs `with sharing`, but only because of the version.",
      fix: "Add `with sharing`, so that a later version change cannot change the behavior.",
    },
  },
  messages: {
    accessWithoutSharing: "all records, without sharing rules",
    accessByDefault: "records of the user, by default",
    accessUnclear: "possibly all records",
    new: "The class is new.",
    changed: "The class was not `without sharing` before.",
    newUndeclared: "The class is new and has no sharing declaration.",
    declarationRemoved: "The sharing declaration was removed.",
    versionLowered:
      "The API version is now lower than {version}.0, and the class has no sharing declaration.",
    dependsOnCaller: "In this API version it depends on the caller if sharing rules apply.",
    unknownVersion: "Its API version is not in the files, so it is not clear if sharing rules apply.",
  },
} as const satisfies Section;

/**
 * From this API version on, a class without a declaration runs "with sharing". This is a fact about
 * Salesforce. The texts of APX-02 and APX-03 also contain it.
 */
export const SAFE_DEFAULT_VERSION = 67;
