import type { SharingRule } from "../metadata/sharing.js";
import { quoteName } from "../text/sanitize.js";
import type { RuleId } from "./catalog.js";
import { type Finding, finding } from "./finding.js";

const EVERYONE = new Set(["allInternalUsers", "allPartnerUsers", "allCustomerPortalUsers"]);

const LEVEL_RANK: ReadonlyMap<string, number> = new Map(
  Object.entries({ none: 0, read: 1, edit: 2, all: 3 }),
);

const levelRank = (level: string | undefined): number | undefined =>
  level === undefined ? 0 : LEVEL_RANK.get(level.toLowerCase());

/** The kinds of audience, without names: "role" for "role:Finance". */
function audienceKinds(rule: SharingRule): string[] {
  return rule.sharedTo.map((audience) => audience.split(":")[0] ?? audience);
}

function ruleIdFor(rule: SharingRule): RuleId {
  const kinds = audienceKinds(rule);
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

/** One way in which a rule opens more records than before. */
interface Change {
  text: string;
  line: number;
}

function changesOf(before: SharingRule, after: SharingRule): Change[] {
  return [
    ...levelChanges(before, after),
    ...accountLevelChanges(before, after),
    ...audienceChanges(before, after),
    ...recordChanges(before, after),
  ];
}

function levelChanges(before: SharingRule, after: SharingRule): Change[] {
  if (!isWiderLevel(before.accessLevel, after.accessLevel)) return [];
  const text = `The access level changes from ${quoteName(before.accessLevel)} to ${quoteName(after.accessLevel)}.`;
  return [{ text, line: after.accessLine }];
}

function accountLevelChanges(before: SharingRule, after: SharingRule): Change[] {
  const oldLevels = new Map(before.accountLevels.map(({ target, level }) => [target, level]));
  return after.accountLevels
    .filter(({ target, level }) => isWiderLevel(oldLevels.get(target), level))
    .map(({ target, level, line }) => ({
      text: `The ${target} access of the account rule changes from ${quoteName(oldLevels.get(target) ?? "None")} to ${quoteName(level)}.`,
      line,
    }));
}

function audienceChanges(before: SharingRule, after: SharingRule): Change[] {
  const added = after.sharedTo.filter((audience) => !before.sharedTo.includes(audience));
  if (added.length === 0) return [];
  return [{ text: `The rule is now shared with ${added.map(quoteName).join(", ")}.`, line: after.line }];
}

function recordChanges(before: SharingRule, after: SharingRule): Change[] {
  const wasOn = new Set(switchesOn(before).map(({ tag }) => tag));
  const changes: Change[] = switchesOn(after)
    .filter(({ tag }) => !wasOn.has(tag))
    .map(({ tag, line }) => ({ text: `${tag} is now on, so the rule covers more records.`, line }));
  const add = (text: string) => changes.push({ text, line: after.line });

  if (before.sharedFrom.join("\n") !== after.sharedFrom.join("\n")) {
    add("The rule now covers the records of other owners.");
  }
  const filter = compareFilters(before, after);
  if (filter === "wider") add("The filter has fewer conditions, so the rule covers more records.");
  if (filter === "unclear") {
    add("The filter is different. The files do not show if the rule covers more or fewer records.");
  }
  return changes;
}

function switchesOn(rule: SharingRule) {
  return rule.extraRecords.filter(({ on }) => on);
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
    rule.filterLogic ? rule.criteria : rule.criteria.toSorted(),
    rule.filterLogic,
    switchesOn(rule).map(({ tag }) => tag),
  ]);
}

export function reviewSharingRules(
  before: ReadonlyMap<string, SharingRule>,
  after: ReadonlyMap<string, SharingRule>,
): Finding[] {
  const oldContents = new Set([...before.values()].map(contentOf));
  return [...after].flatMap(([key, rule]) => {
    const old = before.get(key);
    if (old) return changedRuleFindings(rule, changesOf(old, rule));
    // The same rule under another name gives nobody anything new.
    return oldContents.has(contentOf(rule)) ? [] : [findingFor(rule, rule.line, "The sharing rule is new.")];
  });
}

function changedRuleFindings(rule: SharingRule, changes: readonly Change[]): Finding[] {
  const [first] = changes;
  return first ? [findingFor(rule, first.line, changes.map(({ text }) => text).join(" "))] : [];
}

function findingFor(rule: SharingRule, line: number, whatChanged: string): Finding {
  return finding({
    rule: ruleIdFor(rule),
    file: rule.file,
    line,
    type: "SharingRule",
    name: `${rule.object}.${rule.name}`,
    access: describeRule(rule),
    reason: `${whatChanged}${audienceNote(rule)}`,
  });
}

function describeRule(rule: SharingRule): string[] {
  const audience = rule.sharedTo.map((entry) => entry.replace(":", " ")).join(", ") || "unknown";
  return [
    `${rule.object}: ${rule.accessLevel} for ${audience}`,
    ...rule.accountLevels
      .filter(({ level }) => level.toLowerCase() !== "none")
      .map(({ target, level }) => `${target} of the account: ${level}`),
  ];
}

function audienceNote(rule: SharingRule): string {
  switch (ruleIdFor(rule)) {
    case "SHR-01":
      return " It opens records to people who are not logged in.";
    case "SHR-02":
      return " It opens records to a complete type of user, not to a team.";
    default:
      return audienceKinds(rule).includes("roleAndSubordinates")
        ? " Roles below the chosen role can include site and portal users."
        : "";
  }
}
