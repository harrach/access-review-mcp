import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "../source/errors.js";
import { booleanOf, childNamed, childrenNamed, childText, type XmlNode } from "../source/xml.js";
import { SHARING_RULE_TAGS } from "./classify.js";

export type SharingRuleType = (typeof SHARING_RULE_TAGS)[number];

export interface SharingRule {
  key: string;
  object: string;
  type: SharingRuleType;
  name: string;
  file: string;
  line: number;
  accessLevel: string;
  accessLine: number;
  /** Case, contact and opportunity access that an account rule also gives. */
  accountLevels: ReadonlyArray<{ target: string; level: string; line: number }>;
  /** Audience entries, such as "role:Finance" or "allInternalUsers". */
  sharedTo: string[];
  sharedFrom: string[];
  /** Filter lines. Without filter logic they are all combined with AND, so their order means nothing. */
  criteria: string[];
  filterLogic: string;
  /** Switches that add more records to the rule. */
  extraRecords: ReadonlyArray<{ tag: string; on: boolean; line: number }>;
}

const ROOT_TO_TAG: Readonly<Record<string, SharingRuleType>> = {
  SharingCriteriaRule: "sharingCriteriaRules",
  SharingGuestRule: "sharingGuestRules",
  SharingOwnerRule: "sharingOwnerRules",
  SharingTerritoryRule: "sharingTerritoryRules",
};

export const SHARING_PART_ROOTS = Object.keys(ROOT_TO_TAG);

const ACCOUNT_LEVELS = [
  ["caseAccessLevel", "Case"],
  ["contactAccessLevel", "Contact"],
  ["opportunityAccessLevel", "Opportunity"],
] as const;

const EXTRA_RECORDS = ["includeRecordsOwnedByAll", "includeHVUOwnedRecords"] as const;

function audience(node: XmlNode | undefined): string[] {
  if (!node) return [];
  return node.children
    .map((child) => {
      const value = child.text.trim();
      return value ? `${child.name}:${value}` : child.name;
    })
    .sort();
}

function readRule(object: string, type: SharingRuleType, node: XmlNode, file: string): SharingRule {
  const name = childText(node, "fullName");
  const access = childNamed(node, "accessLevel");
  if (!name || !access) throw new FileProblem(FILE_PROBLEMS.incompleteSharingRule, node.line);
  const settings = childNamed(node, "accountSettings");
  return {
    key: `${object}|${type}|${name}`.toLowerCase(),
    object,
    type,
    name,
    file,
    line: node.line,
    accessLevel: access.text.trim(),
    accessLine: access.line,
    accountLevels: ACCOUNT_LEVELS.flatMap(([tag, target]) => {
      const child = settings && childNamed(settings, tag);
      return child ? [{ target, level: child.text.trim(), line: child.line }] : [];
    }),
    sharedTo: audience(childNamed(node, "sharedTo")),
    sharedFrom: audience(childNamed(node, "sharedFrom")),
    criteria: childrenNamed(node, "criteriaItems").map((item) =>
      JSON.stringify(item.children.map((child) => [child.name, child.text.trim()]).sort(comparePairs)),
    ),
    filterLogic: (childText(node, "booleanFilter") ?? "").replace(/\s+/g, " ").toUpperCase(),
    extraRecords: EXTRA_RECORDS.flatMap((tag) => {
      const child = childNamed(node, tag);
      return child ? [{ tag, on: booleanOf(child), line: child.line }] : [];
    }),
  };
}

function comparePairs(a: string[], b: string[]): number {
  return (a[0] ?? "") < (b[0] ?? "") ? -1 : 1;
}

/** Read a complete sharing rules file, or one split rule. */
export function readSharingRules(object: string, file: string, root: XmlNode): SharingRule[] {
  const single = ROOT_TO_TAG[root.name];
  if (single) return [readRule(object, single, root, file)];
  return SHARING_RULE_TAGS.flatMap((tag) =>
    childrenNamed(root, tag).map((node) => readRule(object, tag, node, file)),
  );
}
