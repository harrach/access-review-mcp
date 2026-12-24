import { type ContainerMap, groupAccess, nameKey } from "./access/effective.js";
import { type Grant, OBJECT_RIGHTS, objectOfField } from "./access/grants.js";
import { loadConfig } from "./config.js";
import type { Container } from "./metadata/container.js";
import type { PermissionSetGroup } from "./metadata/group.js";
import { loadClassifiedFields, loadContainers, loadGroups, type Problem } from "./metadata/load.js";
import { cleanAccess, cleanName, cleanPath, quoteName, quotePath } from "./report/sanitize.js";
import { accessFiles } from "./review.js";
import { describeGrants, isGuest } from "./rules/access.js";
import { compareText } from "./rules/order.js";
import { STRONG_PERMISSIONS, TOP_PERMISSIONS } from "./rules/permissions.js";
import { sensitiveFieldTest } from "./rules/sensitive.js";
import { UserError } from "./source/errors.js";
import type { Snapshot } from "./source/snapshot.js";

export const EXPLAIN_TYPES = [
  "PermissionSet",
  "PermissionSetGroup",
  "Profile",
  "MutingPermissionSet",
] as const;

export type ExplainType = (typeof EXPLAIN_TYPES)[number];

export interface ExplainedObject {
  object: string;
  rights: string[];
  fieldsRead: number;
  fieldsEdit: number;
  sensitiveFields: string[];
  /** For groups: the permission sets that give this access. */
  from: string[];
}

export interface Explanation {
  type: ExplainType;
  name: string;
  files: string[];
  license: string | null;
  isGuest: boolean;
  sessionBased: boolean;
  systemPermissions: Array<{
    name: string;
    strength: "critical" | "high" | "normal";
    meaning: string | null;
    from: string[];
  }>;
  objects: ExplainedObject[];
  /** Only filled when the caller asks for one object. */
  fields: Array<{ field: string; right: "read" | "edit"; sensitive: boolean }>;
  otherAccess: string[];
  includes: string[];
  inGroups: string[];
  muted: Array<{ access: string; mutedBy: string }>;
  notShown: number;
  notes: string[];
}

const MAX_OBJECTS = 200;
const MAX_FIELDS = 500;
const MAX_OTHER = 200;

type AnyGrant = Grant & { from?: string };

interface Found {
  type: ExplainType;
  container?: Container;
  group?: PermissionSetGroup;
}

function find(
  name: string,
  type: ExplainType | undefined,
  sources: Record<Exclude<ExplainType, "PermissionSetGroup">, ContainerMap>,
  groups: ReadonlyMap<string, PermissionSetGroup>,
): Found {
  const key = nameKey(name);
  const found = EXPLAIN_TYPES.filter((entry) => type === undefined || entry === type).flatMap(
    (entry): Found[] => {
      if (entry === "PermissionSetGroup") {
        const group = groups.get(key);
        return group ? [{ type: entry, group }] : [];
      }
      const container = sources[entry].get(key);
      return container ? [{ type: entry, container }] : [];
    },
  );
  const [first, second] = found;
  if (!first) {
    throw new UserError(
      "The project has no permission set, group or profile with that name. Use the API name, which is the file name without its ending.",
    );
  }
  if (second) {
    throw new UserError(
      `More than one component has that name: ${found.map((entry) => entry.type).join(", ")}. Set "type".`,
    );
  }
  return first;
}

/** Say what one permission set, group or profile gives, from the files alone. */
export async function explain(
  snapshot: Snapshot,
  request: { name: string; type?: ExplainType | undefined; object?: string | undefined },
): Promise<Explanation> {
  const { config, broken } = await loadConfig(snapshot);
  snapshot.maxFileBytes = config.maxFileSizeMb * 1024 * 1024;
  const files = accessFiles(snapshot);
  const key = nameKey(request.name);
  const [sets, muting, groups, profiles] = await Promise.all([
    loadContainers(
      snapshot,
      files.filter(({ kind }) => kind === "permissionSet" || kind === "permissionSetPart"),
    ),
    loadContainers(
      snapshot,
      files.filter(({ kind }) => kind === "mutingPermissionSet"),
    ),
    loadGroups(
      snapshot,
      files.filter(({ kind }) => kind === "permissionSetGroup"),
    ),
    loadContainers(
      snapshot,
      files.filter(({ kind, name }) => kind === "profile" && nameKey(name) === key),
    ),
  ]);
  const found = find(
    request.name,
    request.type,
    { PermissionSet: sets.items, MutingPermissionSet: muting.items, Profile: profiles.items },
    groups.items,
  );

  const notes: string[] = [];
  if (broken) notes.push("The settings file is not valid. The default settings were used.");
  const result: Explanation = {
    type: found.type,
    name: "",
    files: [],
    license: null,
    isGuest: false,
    sessionBased: false,
    systemPermissions: [],
    objects: [],
    fields: [],
    otherAccess: [],
    includes: [],
    inGroups: [],
    muted: [],
    notShown: 0,
    notes,
  };

  let grants: AnyGrant[] = [];
  const usedFiles = new Set<string>();
  if (found.group) {
    const { group } = found;
    const access = groupAccess(group, sets.items, muting.items);
    grants = [...access.grants.values()];
    result.name = cleanName(group.name);
    result.sessionBased = group.sessionBased;
    result.includes = group.permissionSets.map(({ name }) => cleanName(name)).sort(compareText);
    usedFiles.add(group.file);
    const members = [
      ...group.permissionSets.map(({ name }) => sets.items.get(nameKey(name))),
      ...group.mutingSets.map(({ name }) => muting.items.get(nameKey(name))),
    ];
    for (const member of members) for (const file of member?.files ?? []) usedFiles.add(file);
    const byMuting = Map.groupBy(access.muted.values(), ({ mutedBy }) => mutedBy);
    result.muted = [...byMuting]
      .flatMap(([mutedBy, entries]) =>
        describeGrants(entries).map((entry) => ({ access: cleanAccess(entry), mutedBy: cleanName(mutedBy) })),
      )
      .sort((a, b) => compareText(a.access, b.access) || compareText(a.mutedBy, b.mutedBy));
    for (const { name } of access.missingSets) {
      notes.push(
        `Permission set ${quoteName(name)} is in the group but not in the project, so its access is missing here.`,
      );
    }
    for (const { name } of access.missingMutingSets) {
      notes.push(
        `Muting permission set ${quoteName(name)} is not in the project, so its effect is missing here.`,
      );
    }
  } else if (found.container) {
    const { container } = found;
    grants = [...container.grants.values()];
    result.name = cleanName(container.name);
    result.license = container.license === undefined ? null : cleanName(container.license);
    result.isGuest = isGuest(container);
    result.sessionBased = container.sessionBased;
    for (const file of container.files) usedFiles.add(file);
    if (found.type === "PermissionSet") {
      result.inGroups = [...groups.items.values()]
        .filter((group) => group.permissionSets.some(({ name }) => nameKey(name) === key))
        .map(({ name }) => cleanName(name))
        .sort(compareText);
    }
    if (found.type === "MutingPermissionSet") {
      notes.push(
        "This is a muting permission set. The access in this list is taken away from the groups that use it.",
      );
    }
    if (found.type === "Profile") {
      notes.push(
        "A retrieved profile can be incomplete. It contains only entries for the components that were retrieved with it.",
      );
    }
  }
  result.files = [...usedFiles].map(cleanPath).sort(compareText);

  const problems = [sets, muting, groups, profiles].flatMap((part): Problem[] => part.problems);
  for (const { file, reason } of problems.filter(({ file }) => usedFiles.has(file))) {
    notes.push(`${quotePath(file)} could not be read, so this answer is not complete. ${reason}`);
  }

  await describe(result, grants, snapshot, request.object, (classified) => {
    const why = sensitiveFieldTest(config, classified);
    return (field) => why(field) !== undefined;
  });
  notes.sort(compareText);
  return result;
}

async function describe(
  result: Explanation,
  grants: readonly AnyGrant[],
  snapshot: Snapshot,
  object: string | undefined,
  testFor: (classified: ReadonlySet<string>) => (field: string) => boolean,
): Promise<void> {
  const fieldNames = new Set(
    grants.filter(({ kind }) => kind === "field").map(({ target }) => target.toLowerCase()),
  );
  const objectNames = new Set([...fieldNames].map(objectOfField));
  const { classified, problems } = await loadClassifiedFields(
    snapshot,
    accessFiles(snapshot).filter(
      ({ kind, name, path }) =>
        (kind === "field" && fieldNames.has(name.toLowerCase())) ||
        (kind === "object" && !path.toLowerCase().endsWith("-meta.xml") && objectNames.has(nameKey(name))),
    ),
  );
  for (const { file } of problems) {
    result.notes.push(`${quotePath(file)} could not be read, so its data classification is not known.`);
  }
  const isSensitive = testFor(classified);
  const fromOf = (entries: readonly AnyGrant[]) =>
    [...new Set(entries.flatMap(({ from }) => (from === undefined ? [] : [cleanName(from)])))].sort(
      compareText,
    );

  result.systemPermissions = grants
    .filter(({ kind }) => kind === "system")
    .map((grant) => {
      const key = grant.target.toLowerCase();
      const meaning = TOP_PERMISSIONS.get(key) ?? null;
      const strength = meaning
        ? ("critical" as const)
        : STRONG_PERMISSIONS.has(key)
          ? ("high" as const)
          : ("normal" as const);
      return { name: cleanName(grant.target), strength, meaning, from: fromOf([grant]) };
    })
    .sort((a, b) => compareText(a.strength, b.strength) || compareText(a.name, b.name));

  const byObject = Map.groupBy(
    grants.filter(({ kind }) => kind === "object" || kind === "field"),
    ({ kind, target }) => (kind === "field" ? objectOfField(target) : target).toLowerCase(),
  );
  const wanted = object?.toLowerCase();
  const objects = [...byObject]
    .filter(([key]) => wanted === undefined || key === wanted)
    .sort(([a], [b]) => compareText(a, b))
    .map(([, entries]): ExplainedObject => {
      const fields = entries.filter(({ kind }) => kind === "field");
      const rights = new Set(entries.filter(({ kind }) => kind === "object").map(({ right }) => right));
      const [first] = entries as [AnyGrant];
      return {
        object: cleanName(first.kind === "field" ? objectOfField(first.target) : first.target),
        rights: OBJECT_RIGHTS.filter((right) => rights.has(right)),
        fieldsRead: fields.filter(({ right }) => right === "read").length,
        fieldsEdit: fields.filter(({ right }) => right === "edit").length,
        sensitiveFields: describeGrants(fields.filter(({ target }) => isSensitive(target))).map(cleanAccess),
        from: fromOf(entries),
      };
    });
  result.objects = objects.slice(0, MAX_OBJECTS);

  if (wanted !== undefined) {
    const fields = [...fieldNames].filter((field) => objectOfField(field) === wanted).sort(compareText);
    const canEdit = new Set(
      grants
        .filter(({ kind, right }) => kind === "field" && right === "edit")
        .map(({ target }) => target.toLowerCase()),
    );
    const spelling = new Map(grants.map(({ target }) => [target.toLowerCase(), target]));
    result.fields = fields.slice(0, MAX_FIELDS).map((field) => ({
      field: cleanName(spelling.get(field) ?? field),
      right: canEdit.has(field) ? "edit" : "read",
      sensitive: isSensitive(field),
    }));
    result.notShown += fields.length - result.fields.length;
  }

  const other = describeGrants(grants.filter(({ kind }) => !["system", "object", "field"].includes(kind)));
  result.otherAccess = other.slice(0, MAX_OTHER).map(cleanAccess);
  result.notShown += objects.length - result.objects.length + other.length - result.otherAccess.length;

  const has = (name: string) => result.systemPermissions.some((entry) => entry.name.toLowerCase() === name);
  if (has("modifyalldata")) {
    result.notes.push(
      "ModifyAllData gives full access to the records of all objects, also of objects that are not in this list.",
    );
  } else if (has("viewalldata")) {
    result.notes.push(
      "ViewAllData gives read access to the records of all objects, also of objects that are not in this list.",
    );
  }
}
