import type { Section } from "./section.js";

/** What the review could not check, and notes about the review itself. */
export const CHECKS = {
  rules: {
    "CHK-01": {
      severity: "high",
      finds:
        "A file that the server cannot check: broken, too large, with XML that is not permitted, or a symbolic link",
      reason: "{problem} Its access is not part of this review.",
      fix: "Repair the file, or review it by hand.",
    },
    "CHK-02": {
      severity: "medium",
      finds: "A group that now includes a permission set that is not in the project",
      reason: "The permission set is not in the project files, so its access is unknown.",
      fix: "Retrieve the permission set into the project, or check its access in the org.",
    },
  },
  messages: {
    accessOfFile: "unknown",
    accessOfMissingSet: "everything in {set}",
    oldVersionUnreadable:
      "The old version of {file} could not be read, so all of its access is shown as new.",
    goneFromProfiles:
      "Access entries that are gone from profile files without being set to false: {count}. The org may still have them.",
    projectSettingsChanged:
      "This change also edits {file}. The review used the settings from before the change, so that a change cannot loosen its own review.",
    projectSettingsBroken:
      "The settings from before the change are not valid. The default settings were used.",
    nothingChanged:
      "No access files are different between the two states. Check that you compared the right ones.",
  },
} as const satisfies Section;
