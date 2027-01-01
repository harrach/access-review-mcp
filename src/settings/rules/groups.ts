import type { Section } from "./section.js";

export const GROUPS = {
  rules: {
    "MUT-01": {
      severity: "info",
      finds: "New access that all permission set groups with this set mute",
      reason:
        "Every group with this permission set takes the access away again with a muting permission set.",
      fix: "Nothing to do in the groups. The access is still active if somebody has the permission set directly.",
    },
  },
  /** These come before the reason of the rule for the access itself, and replace its fix. */
  messages: {
    unmuted: "The access was muted by {mutingSet} before. Now it is active again.",
    unmutedFix: "Mute this access again, or confirm that everybody in the group needs it.",
    setJoined: "Permission set {set} joined this group.",
    groupIsNew: "The group is new and includes permission set {set}.",
    joinedFix:
      "Take the permission set out of the group, or mute this access in the group, if not everybody in the group needs it.",
    missingSets:
      "Permission sets of group {group} that are not in the project: {sets}. Their access is not included.",
    missingMutingSet:
      "Group {group} uses muting permission set {mutingSet}, which is not in the project. Its effect is not included.",
  },
} as const satisfies Section;
