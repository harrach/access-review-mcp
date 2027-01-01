import type { SharingRule } from "../metadata/sharing.js";
import { quoteName } from "../report/sanitize.js";
import type { Finding, RuleId } from "./catalog.js";
import { finding } from "./finding.js";

const EVERYONE = new Set(["allInternalUsers", "allPartnerUsers", "allCustomerPortalUsers"]);

const LEVEL_RANK: ReadonlyMap<string, number> = new Map(
  Object.entries({ none: 0, read: 1, edit: 2, all: 3 }),
);

const levelRank = (level: string | undefined): number | undefined =>
  level === undefined ? 0 : LEVEL_RANK.get(level.toLowerCase());

const kindOf = (audience: string): string => audience.split(":")[0] ?? audience;

function ruleIdFor(rule: SharingRule, audience: readonly string[]): RuleId {
  const kinds = audience.map(kindOf);
  if (rule.type === "sharingGuestRules" || kinds.includes("guestUser")) return "SHR-01";
  return kinds.some((kind) => EVERYONE.has(kind)) ? "SHR-02" : "SHR-03";
}

/** True when the level goes up, or when one of the two values is not known. */
function isWiderLevel(before: string | undefined, after: string | undefined): boolean {
  if (before?.toLowerCase() === after?.toLowerCase()) return false;
  const old = levelRank(before);
  const now = levelRank(after);
  return old === undefined || now === undefined || now > old;
}

type FilterChange = "same" | "narrower" | "wider" | "unclear";

/**
 * Compare two filters. Without filter logic, all lines are combined with AND: one line more means
 * fewer records, one line less means more records. All other changes need a person.
 */
export function compareFilters(before: SharingRule, after: SharingRule): FilterChange {
  if (before.filterLogic || after.filterLogic) {
    const same =
      before.filterLogic === after.filterLogic && before.criteria.join("\n") === after.criteria.join("\n");
    return same ? "same" : "unclear";
  }
  const old = new Set(before.criteria);
  const now = new Set(after.criteria);
  const kept = [...now].filter((line) => old.has(line)).length;
  if (kept === old.size && kept === now.size) return "same";
  if (kept === old.size) return "narrower";
  if (kept === now.size) return "wider";
  return "unclear";
}

interface Change {
  text: string;
  line: number;
}

function changesOf(before: SharingRule, after: SharingRule): Change[] {
  const changes: Change[] = [];
  const add = (text: string, line = after.line) => changes.push({ text, line });

  if (isWiderLevel(before.accessLevel, after.accessLevel)) {
    add(
      `The access level changes from ${quoteName(before.accessLevel)} to ${quoteName(after.accessLevel)}.`,
      after.accessLine,
    );
  }
  for (const { target, level, line } of after.accountLevels) {
    const old = before.accountLevels.find((entry) => entry.target === target)?.level;
    if (isWiderLevel(old, level)) {
      add(
        `The ${target} access of the account rule changes from ${quoteName(old ?? "None")} to ${quoteName(level)}.`,
        line,
      );
    }
  }
  const oldAudience = new Set(before.sharedTo);
  const newAudience = after.sharedTo.filter((entry) => !oldAudience.has(entry));
  if (newAudience.length > 0) add(`The rule is now shared with ${newAudience.map(quoteName).join(", ")}.`);
  for (const { tag, on, line } of after.extraRecords) {
    if (on && !before.extraRecords.some((entry) => entry.tag === tag && entry.on))
      add(`${tag} is now on, so the rule covers more records.`, line);
  }
  if (before.sharedFrom.join("\n") !== after.sharedFrom.join("\n"))
    add("The rule now covers the records of other owners.");
  const filter = compareFilters(before, after);
  if (filter === "wider") add("The filter has fewer conditions, so the rule covers more records.");
  if (filter === "unclear")
    add("The filter is different. The files do not show if the rule covers more or fewer records.");
  return changes;
}

function describe(rule: SharingRule): string[] {
  const audience =
    rule.sharedTo.length > 0 ? rule.sharedTo.map((entry) => entry.replace(":", " ")).join(", ") : "unknown";
  return [
    `${rule.object}: ${rule.accessLevel} for ${audience}`,
    ...rule.accountLevels
      .filter(({ level }) => level.toLowerCase() !== "none")
      .map(({ target, level }) => `${target} of the account: ${level}`),
  ];
}

/** Everything in a rule except its name. Two rules with the same content share the same records. */
function contentOf(rule: SharingRule): string {
  return JSON.stringify([
    rule.object.toLowerCase(),
    rule.type,
    rule.accessLevel,
    rule.accountLevels.map(({ target, level }) => [target, level]),
    rule.sharedTo,
    rule.sharedFrom,
    rule.filterLogic ? rule.criteria : [...rule.criteria].sort(),
    rule.filterLogic,
    rule.extraRecords.filter(({ on }) => on).map(({ tag }) => tag),
  ]);
}

export function reviewSharingRules(
  before: ReadonlyMap<string, SharingRule>,
  after: ReadonlyMap<string, SharingRule>,
): Finding[] {
  const findings: Finding[] = [];
  const existing = new Set([...before.values()].map(contentOf));
  const report = (rule: SharingRule, line: number, reason: string) =>
    findings.push(
      finding({
        rule: ruleIdFor(rule, rule.sharedTo),
        file: rule.file,
        line,
        type: "SharingRule",
        name: `${rule.object}.${rule.name}`,
        access: describe(rule),
        reason,
      }),
    );

  for (const [key, rule] of after) {
    const old = before.get(key);
    if (!old) {
      // The same rule under another name gives nobody anything new.
      if (!existing.has(contentOf(rule)))
        report(rule, rule.line, `The sharing rule is new.${audienceNote(rule)}`);
      continue;
    }
    const changes = changesOf(old, rule);
    const [first] = changes;
    if (first)
      report(rule, first.line, `${changes.map((change) => change.text).join(" ")}${audienceNote(rule)}`);
  }
  return findings;
}

function audienceNote(rule: SharingRule): string {
  const kinds = rule.sharedTo.map(kindOf);
  if (ruleIdFor(rule, rule.sharedTo) === "SHR-01")
    return " It opens records to people who are not logged in.";
  if (kinds.some((kind) => EVERYONE.has(kind)))
    return " It opens records to a complete type of user, not to a team.";
  if (kinds.includes("roleAndSubordinates"))
    return " Roles below the chosen role can include site and portal users.";
  return "";
}
