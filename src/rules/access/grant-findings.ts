import { describeGrants } from "../../access/describe-grants.js";
import type { Grant } from "../../metadata/grant.js";
import { nameKey, objectOfField } from "../../metadata/names.js";
import { compareText } from "../../text/compare.js";
import type { RuleId } from "../catalog.js";
import { type Finding, finding } from "../finding.js";
import { meaningOf } from "../permissions.js";
import type { WhySensitive } from "../sensitive.js";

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
  const related = Map.groupBy(newGrants, relatedKey);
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
    reason: [cause?.text, effectOf(rule, grants, isSensitive)].filter(Boolean).join(" "),
    fix: cause?.fix,
  });
}

function compareByPlace(a: NewGrant, b: NewGrant): number {
  return compareText(a.grant.file, b.grant.file) || a.grant.line - b.grant.line;
}

/** What the new rights let people do. */
function effectOf(rule: RuleId, grants: readonly Grant[], isSensitive: WhySensitive): string {
  switch (rule) {
    case "SYS-01":
      return `With this permission, a user can ${meaningOf(grants[0]?.target ?? "") ?? "control the org"}.`;
    case "SYS-02":
      return "This is a strong permission for the whole org, not only for some records.";
    case "OBJ-01":
      return "This access ignores sharing rules or field permissions on the object.";
    case "OBJ-02":
      return "Users can delete records of this object.";
    case "FLD-01":
      return sensitiveText(grants, isSensitive);
    case "GST-01":
    case "GST-02":
    case "GST-03":
      return [
        "Guest users are not logged in. Anyone on the internet can use this access.",
        sensitiveText(grants, isSensitive),
      ]
        .filter(Boolean)
        .join(" ");
    case "MUT-01":
      return "Every group with this permission set takes the access away again with a muting permission set.";
    default:
      return "This access is new.";
  }
}

/** Empty when no field is sensitive. */
function sensitiveText(grants: readonly Grant[], isSensitive: WhySensitive): string {
  const fields = grants.filter(({ kind }) => kind === "field");
  const reasons = new Set(fields.flatMap(({ target }) => isSensitive(target) ?? []));
  return reasons.size > 0 ? `The field is sensitive: ${[...reasons].sort(compareText).join(", ")}.` : "";
}
