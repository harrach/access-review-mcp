import type { Grant } from "../../metadata/grant.js";
import type { RuleId } from "../catalog.js";
import { type Strength, strengthOf } from "../permissions.js";
import type { WhySensitive } from "../sensitive.js";

const SYSTEM_RULE: Readonly<Record<Strength, RuleId>> = {
  critical: "SYS-01",
  high: "SYS-02",
  normal: "SYS-03",
};

const RIGHTS_THAT_FOLLOW_SHARING = new Set(["read", "create", "edit"]);

/** The rule for a right that somebody gets. Guest users have stricter rules, because they do not log in. */
export function ruleForGrant(grant: Grant, isForGuests: boolean, isSensitive: WhySensitive): RuleId {
  return isForGuests ? ruleForGuests(grant, isSensitive) : ruleForUsers(grant, isSensitive);
}

function ruleForUsers({ kind, target, right }: Grant, isSensitive: WhySensitive): RuleId {
  switch (kind) {
    case "system":
      return SYSTEM_RULE[strengthOf(target)];
    case "object":
      if (right === "delete") return "OBJ-02";
      return RIGHTS_THAT_FOLLOW_SHARING.has(right) ? "OBJ-03" : "OBJ-01";
    case "field":
      return isSensitive(target) ? "FLD-01" : "FLD-02";
    default:
      return "ACC-01";
  }
}

function ruleForGuests({ kind, target, right }: Grant, isSensitive: WhySensitive): RuleId {
  switch (kind) {
    case "system":
      return strengthOf(target) === "normal" ? "GST-02" : "GST-01";
    case "object":
      return right === "read" ? "GST-02" : "GST-01";
    case "field":
      return isSensitive(target) ? "GST-01" : "GST-03";
    default:
      return "GST-02";
  }
}
