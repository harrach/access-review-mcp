import { type Grant, type GrantKind, OBJECT_RIGHTS } from "../metadata/grant.js";
import { nameKey } from "../metadata/names.js";
import { NAMES } from "../settings/texts/names.js";
import { compareText } from "../text/compare.js";

const KIND_NAMES: Partial<Record<GrantKind, string>> = NAMES.accessKinds;

/** Other rights keep the name that Salesforce uses in the file. */
const RIGHT_NAMES: ReadonlyMap<string, string> = new Map(Object.entries(NAMES.rights));

const RIGHT_ORDER: readonly string[] = OBJECT_RIGHTS;

/** Write rights in short form: "Contact: read, edit". */
export function describeGrants(grants: readonly Grant[]): string[] {
  const byTarget = Map.groupBy(grants, (grant) => `${grant.kind}|${nameKey(labelOf(grant))}`);
  return [...byTarget.values()].map(describeTarget).sort(compareText);
}

function describeTarget(grants: readonly Grant[]): string {
  const label = grants[0] ? labelOf(grants[0]) : "";
  const rights = grants
    .map(({ right }) => right)
    .filter((right) => right !== "on")
    .sort(compareRights)
    .map((right) => RIGHT_NAMES.get(right) ?? right);
  return rights.length > 0 ? `${label}: ${rights.join(", ")}` : label;
}

function labelOf({ kind, target }: Grant): string {
  const label = KIND_NAMES[kind];
  return label ? `${label} ${target}` : target;
}

function compareRights(a: string, b: string): number {
  return RIGHT_ORDER.indexOf(a) - RIGHT_ORDER.indexOf(b) || compareText(a, b);
}
