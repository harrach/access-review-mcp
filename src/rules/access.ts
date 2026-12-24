import { type ContainerMap, type GroupAccess, groupAccess, nameKey } from "../access/effective.js";
import { covers, type Grant, type GrantMap, OBJECT_RIGHTS, objectOfField } from "../access/grants.js";
import type { Container } from "../metadata/container.js";
import type { PermissionSetGroup, Reference } from "../metadata/group.js";
import { quoteName } from "../report/sanitize.js";
import type { Finding, RuleId } from "./catalog.js";
import { finding } from "./finding.js";
import { compareText } from "./order.js";
import { STRONG_PERMISSIONS, TOP_PERMISSIONS } from "./permissions.js";
import type { WhySensitive } from "./sensitive.js";

/** Permission sets, groups and profiles of one project state. */
export interface AccessState {
  permissionSets: ContainerMap;
  mutingSets: ContainerMap;
  groups: ReadonlyMap<string, PermissionSetGroup>;
  profiles: ContainerMap;
}

export interface AccessChanges {
  findings: Finding[];
  /** Rights that permission sets, groups and profiles clearly lose. */
  removed: number;
  /** Rights that are gone from a profile file, without being set to false. */
  missingFromProfiles: number;
  notes: string[];
}

const NO_GRANTS: GrantMap = new Map();

function gained(before: GrantMap, after: GrantMap): Grant[] {
  return [...after.values()].filter((grant) => !covers(before, grant));
}

function lostCount(before: GrantMap, after: GrantMap): number {
  return [...before.values()].filter((grant) => !covers(after, grant)).length;
}

export function isGuest(...containers: Array<Container | undefined>): boolean {
  return containers.some((container) => /\bguest\b/i.test(container?.license ?? ""));
}

export function ruleFor(grant: Grant, guest: boolean, isSensitive: WhySensitive): RuleId {
  const target = grant.target.toLowerCase();
  if (grant.kind === "system") {
    const isTop = TOP_PERMISSIONS.has(target);
    const isStrong = STRONG_PERMISSIONS.has(target);
    if (guest) return isTop || isStrong ? "GST-01" : "GST-02";
    return isTop ? "SYS-01" : isStrong ? "SYS-02" : "SYS-03";
  }
  if (grant.kind === "object") {
    if (guest) return grant.right === "read" ? "GST-02" : "GST-01";
    if (grant.right === "delete") return "OBJ-02";
    return grant.right === "read" || grant.right === "create" || grant.right === "edit" ? "OBJ-03" : "OBJ-01";
  }
  if (grant.kind === "field") {
    if (isSensitive(grant.target)) return guest ? "GST-01" : "FLD-01";
    return guest ? "GST-03" : "FLD-02";
  }
  return guest ? "GST-02" : "ACC-01";
}

/** Rules that make one finding per permission set instead of one per object or permission. */
const ONE_PER_CONTAINER = new Set<RuleId>(["SYS-03", "OBJ-03", "FLD-02", "ACC-01", "GST-03", "MUT-01"]);

function subjectOf(grant: Grant): string {
  return grant.kind === "field" ? objectOfField(grant.target) : grant.target;
}

const KIND_LABEL: Partial<Record<Grant["kind"], string>> = {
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

const RIGHT_ORDER: readonly string[] = [...OBJECT_RIGHTS, "on"];

/** Write rights in short form: "Contact: read, edit". */
export function describeGrants(grants: readonly Grant[]): string[] {
  const byTarget = new Map<string, { label: string; rights: string[] }>();
  for (const grant of grants) {
    const kind = KIND_LABEL[grant.kind];
    const label = kind ? `${kind} ${grant.target}` : grant.target;
    const key = `${grant.kind}|${label.toLowerCase()}`;
    const entry = byTarget.get(key) ?? { label, rights: [] };
    if (grant.right !== "on") entry.rights.push(grant.right);
    byTarget.set(key, entry);
  }
  return [...byTarget.values()]
    .map(({ label, rights }) => {
      const ordered = rights.sort(
        (a, b) => RIGHT_ORDER.indexOf(a) - RIGHT_ORDER.indexOf(b) || compareText(a, b),
      );
      return ordered.length > 0 ? `${label}: ${ordered.join(", ")}` : label;
    })
    .sort(compareText);
}

interface Cause {
  /** Findings with a different cause are never put together. */
  key: string;
  text: string;
  /** A better fix than the one of the rule. */
  fix?: string;
  /** Where the change was made, if that is not where the right itself is written. */
  place?: { file: string; line: number | null };
}

interface Item {
  grant: Grant;
  rule: RuleId;
  cause: Cause;
  alsoThrough: string[];
}

function whatItMeans(rule: RuleId, grants: readonly Grant[], isSensitive: WhySensitive): string {
  const target = grants[0]?.target ?? "";
  const top = TOP_PERMISSIONS.get(target.toLowerCase());
  switch (rule) {
    case "SYS-01":
      return `With this permission, a user can ${top ?? "control the org"}.`;
    case "SYS-02":
      return "This is a strong permission for the whole org, not only for some records.";
    case "OBJ-01":
      return "This access ignores sharing rules or field permissions on the object.";
    case "OBJ-02":
      return "Users can delete records of this object.";
    case "FLD-01":
      return whySensitive(grants, isSensitive);
    case "GST-01":
    case "GST-02":
    case "GST-03": {
      const guests = "Guest users are not logged in. Anyone on the internet can use this access.";
      return [guests, whySensitive(grants, isSensitive)].filter(Boolean).join(" ");
    }
    case "MUT-01":
      return "Every group with this permission set takes the access away again with a muting permission set.";
    default:
      return "This access is new.";
  }
}

function whySensitive(grants: readonly Grant[], isSensitive: WhySensitive): string {
  const reasons = grants.flatMap((grant) =>
    grant.kind === "field" ? (isSensitive(grant.target) ?? []) : [],
  );
  return reasons.length > 0
    ? `The field is sensitive: ${[...new Set(reasons)].sort(compareText).join(", ")}.`
    : "";
}

function toFindings(
  type: string,
  container: { name: string },
  items: readonly Item[],
  isSensitive: WhySensitive,
): Finding[] {
  const buckets = new Map<string, Item[]>();
  for (const item of items) {
    const subject = ONE_PER_CONTAINER.has(item.rule)
      ? ""
      : `${item.grant.kind}|${subjectOf(item.grant).toLowerCase()}`;
    const key = [item.rule, subject, item.cause.key, ...item.alsoThrough].join("\n");
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  return [...buckets.values()].map((bucket) => {
    const [first] = [...bucket].sort(
      (a, b) => compareText(a.grant.file, b.grant.file) || a.grant.line - b.grant.line,
    ) as [Item, ...Item[]];
    const grants = bucket.map((item) => item.grant);
    const place = first.cause.place ?? { file: first.grant.file, line: first.grant.line };
    return finding({
      rule: first.rule,
      file: place.file,
      line: place.line,
      type,
      name: container.name,
      access: describeGrants(grants),
      alsoThrough: first.alsoThrough,
      reason: [first.cause.text, whatItMeans(first.rule, grants, isSensitive)].filter(Boolean).join(" "),
      fix: first.cause.fix,
    });
  });
}

const IN_FILE: Cause = { key: "", text: "" };

/** Compare who has which access before and after, with groups and muting taken into account. */
export function reviewAccess(
  before: AccessState,
  after: AccessState,
  isSensitive: WhySensitive,
): AccessChanges {
  const result: AccessChanges = { findings: [], removed: 0, missingFromProfiles: 0, notes: [] };

  const groupsBefore = effectiveGroups(before);
  const groupsAfter = effectiveGroups(after);

  reviewProfiles(before, after, isSensitive, result);
  const gainedBySet = reviewPermissionSets(before, after, groupsBefore, groupsAfter, isSensitive, result);
  reviewGroups(before, after, groupsBefore, groupsAfter, gainedBySet, isSensitive, result);
  return result;
}

function effectiveGroups(state: AccessState): Map<string, GroupAccess> {
  return new Map(
    [...state.groups].map(([key, group]) => [
      key,
      groupAccess(group, state.permissionSets, state.mutingSets),
    ]),
  );
}

function reviewProfiles(
  before: AccessState,
  after: AccessState,
  isSensitive: WhySensitive,
  result: AccessChanges,
) {
  for (const [key, profile] of after.profiles) {
    const old = before.profiles.get(key);
    const guest = isGuest(old, profile);
    const items = gained(old?.grants ?? NO_GRANTS, profile.grants).map((grant) => ({
      grant,
      rule: ruleFor(grant, guest, isSensitive),
      cause: IN_FILE,
      alsoThrough: [],
    }));
    result.findings.push(...toFindings("Profile", profile, items, isSensitive));
    for (const grant of old?.grants.values() ?? []) {
      if (covers(profile.grants, grant)) continue;
      if (profile.denied.has(grant.key)) result.removed += 1;
      else result.missingFromProfiles += 1;
    }
  }
}

function reviewPermissionSets(
  before: AccessState,
  after: AccessState,
  groupsBefore: ReadonlyMap<string, GroupAccess>,
  groupsAfter: ReadonlyMap<string, GroupAccess>,
  isSensitive: WhySensitive,
  result: AccessChanges,
): Map<string, Set<string>> {
  const gainedBySet = new Map<string, Set<string>>();
  for (const [key, set] of after.permissionSets) {
    const old = before.permissionSets.get(key);
    const news = gained(old?.grants ?? NO_GRANTS, set.grants);
    gainedBySet.set(key, new Set(news.map((grant) => grant.key)));
    result.removed += lostCount(old?.grants ?? NO_GRANTS, set.grants);
    result.findings.push(...sessionFinding("PermissionSet", old, set, set.grants.size > 0));
    if (news.length === 0) continue;

    const groups = [...groupsAfter].filter(([, access]) =>
      access.group.permissionSets.some((reference) => nameKey(reference.name) === key),
    );
    const guest = isGuest(old, set);
    const items = news.map((grant): Item => {
      const open = groups.filter(([, access]) => access.grants.has(grant.key));
      const mutedEverywhere = groups.length > 0 && open.length === 0;
      return {
        grant,
        rule: mutedEverywhere ? "MUT-01" : ruleFor(grant, guest, isSensitive),
        cause: IN_FILE,
        alsoThrough: open
          .filter(([groupKey]) => !covers(groupsBefore.get(groupKey)?.grants ?? NO_GRANTS, grant))
          .map(([, access]) => access.group.name)
          .sort(compareText),
      };
    });
    result.findings.push(...toFindings("PermissionSet", set, items, isSensitive));
  }
  for (const [key, old] of before.permissionSets) {
    if (!after.permissionSets.has(key)) result.removed += old.grants.size;
  }
  return gainedBySet;
}

function reviewGroups(
  before: AccessState,
  after: AccessState,
  groupsBefore: ReadonlyMap<string, GroupAccess>,
  groupsAfter: ReadonlyMap<string, GroupAccess>,
  gainedBySet: ReadonlyMap<string, ReadonlySet<string>>,
  isSensitive: WhySensitive,
  result: AccessChanges,
) {
  for (const [key, access] of groupsAfter) {
    const old = groupsBefore.get(key);
    const { group } = access;
    result.removed += lostByGroup(old, access.grants, after);
    result.findings.push(...sessionFinding("PermissionSetGroup", old?.group, group, access.grants.size > 0));
    result.findings.push(...unknownSets(old, access));

    const items: Item[] = [];
    for (const grant of gained(old?.grants ?? NO_GRANTS, access.grants)) {
      const givers = group.permissionSets.filter((reference) =>
        after.permissionSets.get(nameKey(reference.name))?.grants.has(grant.key),
      );
      // Already reported on the permission set itself, with this group in "alsoThrough".
      if (givers.some((reference) => gainedBySet.get(nameKey(reference.name))?.has(grant.key))) continue;
      const guest = isGuest(...givers.map((reference) => after.permissionSets.get(nameKey(reference.name))));
      items.push({
        grant,
        rule: ruleFor(grant, guest, isSensitive),
        cause: groupCause(grant, givers, old, access, before, after),
        alsoThrough: [],
      });
    }
    result.findings.push(...toFindings("PermissionSetGroup", group, items, isSensitive));

    for (const reference of access.missingMutingSets) {
      result.notes.push(
        `Group ${quoteName(group.name)} uses muting permission set ${quoteName(reference.name)}, which is not in the project. Its effect is not included.`,
      );
    }
  }
  for (const [key, old] of groupsBefore) {
    if (!groupsAfter.has(key)) result.removed += lostByGroup(old, NO_GRANTS, after);
  }
}

/** Rights that only the group lost. When a permission set lost them, they are already counted there. */
function lostByGroup(old: GroupAccess | undefined, now: GrantMap, after: AccessState): number {
  return [...(old?.grants.values() ?? [])].filter(
    (grant) => !covers(now, grant) && after.permissionSets.get(nameKey(grant.from))?.grants.has(grant.key),
  ).length;
}

/** Say why a group gives more than before, although none of its permission sets has changed. */
function groupCause(
  grant: Grant,
  givers: readonly Reference[],
  old: GroupAccess | undefined,
  access: GroupAccess,
  before: AccessState,
  after: AccessState,
): Cause {
  const { group } = access;
  const muted = old?.muted.get(grant.key);
  if (muted) {
    return {
      key: `unmuted ${muted.mutedBy}`,
      text: `The access was muted by ${quoteName(muted.mutedBy)} before. Now it is active again.`,
      fix: "Mute this access again, or confirm that everybody in the group needs it.",
      place: unmutePlace(muted.mutedBy, group, before, after),
    };
  }
  const giver = givers[0];
  const name = giver?.name ?? grant.file;
  return {
    key: `joined ${name}`,
    text: old
      ? `Permission set ${quoteName(name)} joined this group.`
      : `The group is new and includes permission set ${quoteName(name)}.`,
    fix: "Take the permission set out of the group, or mute this access in the group, if not everybody in the group needs it.",
    place: { file: group.file, line: giver?.line ?? null },
  };
}

function unmutePlace(mutedBy: string, group: PermissionSetGroup, before: AccessState, after: AccessState) {
  const stillUsed = group.mutingSets.some((reference) => nameKey(reference.name) === nameKey(mutedBy));
  const muting = after.mutingSets.get(nameKey(mutedBy)) ?? before.mutingSets.get(nameKey(mutedBy));
  return stillUsed && muting ? { file: muting.file, line: null } : { file: group.file, line: null };
}

function unknownSets(old: GroupAccess | undefined, access: GroupAccess): Finding[] {
  const known = new Set(old?.group.permissionSets.map((reference) => nameKey(reference.name)));
  return access.missingSets
    .filter((reference) => !known.has(nameKey(reference.name)))
    .map((reference) =>
      finding({
        rule: "CHK-02",
        file: access.group.file,
        line: reference.line,
        type: "PermissionSetGroup",
        name: access.group.name,
        access: [`everything in ${reference.name}`],
        reason: "The permission set is not in the project files, so its access is unknown.",
      }),
    );
}

interface SessionBased {
  name: string;
  file: string;
  sessionBased: boolean;
  sessionLine?: number;
}

function sessionFinding(
  type: string,
  old: SessionBased | undefined,
  now: SessionBased,
  givesAccess: boolean,
): Finding[] {
  if (!old?.sessionBased || now.sessionBased || !givesAccess) return [];
  return [
    finding({
      rule: "SES-01",
      file: now.file,
      line: now.sessionLine ?? null,
      type,
      name: now.name,
      access: ["all its access, without activation"],
      reason: "Before, users had to activate this access in their session. Now it is always active.",
    }),
  ];
}
