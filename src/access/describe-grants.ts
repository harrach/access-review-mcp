import { type Grant, type GrantKind, OBJECT_RIGHTS } from "../metadata/grant.js";
import { nameKey } from "../metadata/names.js";
import { compareText } from "../text/compare.js";

/** Put before the name. System permissions, objects and fields are clear without it. */
const KIND_LABEL: Partial<Record<GrantKind, string>> = {
  apexClass: "Apex class",
  page: "page",
  flow: "flow",
  customPermission: "custom permission",
  externalCredential: "external credential",
  externalDataSource: "external data source",
  agent: "agent",
  customSetting: "custom setting",
  customMetadataType: "custom metadata type",
  dataSpace: "data space",
};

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
    .sort(compareRights);
  return rights.length > 0 ? `${label}: ${rights.join(", ")}` : label;
}

function labelOf({ kind, target }: Grant): string {
  const label = KIND_LABEL[kind];
  return label ? `${label} ${target}` : target;
}

function compareRights(a: string, b: string): number {
  return RIGHT_ORDER.indexOf(a) - RIGHT_ORDER.indexOf(b) || compareText(a, b);
}
