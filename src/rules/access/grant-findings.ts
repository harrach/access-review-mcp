import { describeGrants } from "../../access/describe-grants.js";
import type { Grant } from "../../metadata/grant.js";
import { nameKey, objectOfField } from "../../metadata/names.js";
import type { Rule } from "../../settings/rules/section.js";
import { SYSTEM_PERMISSIONS } from "../../settings/rules/system-permissions.js";
import { compareText } from "../../text/compare.js";
import { fill } from "../../text/fill.js";
import { RULES, type RuleId } from "../catalog.js";
import { type Finding, finding } from "../finding.js";
import { meaningOf } from "../permissions.js";
import type { WhySensitive } from "../sensitive.js";
import { joinIncludedAccess } from "./included-access.js";

/** Why somebody gets a right, when the file with the right itself does not explain it. */
export interface Cause {
  /** Findings with a different cause are never put together. */
  key: string;
  text: string;
  /** A better fix than the one of the rule. */
  fix: string;
  /** Where the change was made. */
  place: { file: string; line: number | null };
}

/** A right that somebody gets through this change. */
export interface NewGrant {
  grant: Grant;
  rule: RuleId;
  cause?: Cause;
  /** Names of the groups that now give the same right. */
  alsoThrough?: readonly string[];
  /** For a system permission: number of objects with new rights that it includes. */
  includedObjects?: number;
}

/** The permission set, group or profile that gives the rights. */
export interface Giver {
  type: "PermissionSet" | "PermissionSetGroup" | "Profile";
  name: string;
}

/** Rules that make one finding per permission set instead of one per object or permission. */
const ONE_PER_GIVER = new Set<RuleId>(["SYS-03", "OBJ-03", "FLD-02", "ACC-01", "GST-03", "MUT-01"]);

/** Make findings for new rights. Rights that belong together are in one finding. */
export function grantFindings(
  giver: Giver,
  newGrants: readonly NewGrant[],
  isSensitive: WhySensitive,
): Finding[] {
  const related = Map.groupBy(joinIncludedAccess(newGrants), relatedKey);
  return [...related.values()].map((group) => findingFor(giver, group, isSensitive));
}

function relatedKey({ grant, rule, cause, alsoThrough = [] }: NewGrant): string {
  const subject = ONE_PER_GIVER.has(rule) ? "" : `${grant.kind}|${nameKey(subjectOf(grant))}`;
  return [rule, subject, cause?.key ?? "", ...alsoThrough].join("\n");
}

/** Fields of the same object belong together. */
function subjectOf({ kind, target }: Grant): string {
  return kind === "field" ? objectOfField(target) : target;
}

function findingFor(giver: Giver, related: readonly NewGrant[], isSensitive: WhySensitive): Finding {
  const [first] = related.toSorted(compareByPlace) as [NewGrant, ...NewGrant[]];
  const { rule, cause, alsoThrough = [] } = first;
  const grants = related.map(({ grant }) => grant);
  const { file, line } = cause?.place ?? first.grant;
  return finding({
    rule,
    file,
    line,
    type: giver.type,
    name: giver.name,
    access: describeGrants(grants),
    alsoThrough,
    reason: [cause?.text, reasonFor(rule, grants, isSensitive), includedReason(related)]
      .filter(Boolean)
      .join(" "),
    fix: cause?.fix,
  });
}

function compareByPlace(a: NewGrant, b: NewGrant): number {
  return compareText(a.grant.file, b.grant.file) || a.grant.line - b.grant.line;
}

/** Empty when the permission includes no other new access. */
function includedReason(related: readonly NewGrant[]): string {
  const count = related.reduce((total, { includedObjects = 0 }) => total + includedObjects, 0);
  if (count === 0) return "";
  return fill(SYSTEM_PERMISSIONS.messages.includedObjects, { count: String(count) });
}

/** Why the new rights matter. */
function reasonFor(rule: RuleId, grants: readonly Grant[], isSensitive: WhySensitive): string {
  switch (rule) {
    case "SYS-01": {
      const permission = grants[0]?.target ?? "";
      return fill(RULES[rule].reason, { meaning: meaningOf(permission) ?? permission });
    }
    case "FLD-01":
      return sensitiveReason(grants, isSensitive);
    case "GST-01":
    case "GST-02":
    case "GST-03":
      return [RULES[rule].reason, sensitiveReason(grants, isSensitive)].filter(Boolean).join(" ");
    default: {
      const { reason = "" }: Rule = RULES[rule];
      return reason;
    }
  }
}

/** Empty when no field is sensitive. */
function sensitiveReason(grants: readonly Grant[], isSensitive: WhySensitive): string {
  const fields = grants.filter(({ kind }) => kind === "field");
  const reasons = new Set(fields.flatMap(({ target }) => isSensitive(target) ?? []));
  if (reasons.size === 0) return "";
  return fill(RULES["FLD-01"].reason, { why: [...reasons].sort(compareText).join(", ") });
}
