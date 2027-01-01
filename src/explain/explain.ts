import { loadConfig, maxFileBytes } from "../config.js";
import { type LoadedAccess, loadAccess, problemsIn } from "../load/access.js";
import { fieldsIn, loadClassifiedFields } from "../load/classified-fields.js";
import { loadNamespace, withoutNamespaceInGroups } from "../load/namespace.js";
import { accessFiles } from "../metadata/classify.js";
import { nameKey } from "../metadata/names.js";
import { sensitiveFieldTest } from "../rules/sensitive.js";
import { EXPLANATION } from "../settings/texts/explanation.js";
import type { Snapshot } from "../source/snapshot.js";
import { compareText } from "../text/compare.js";
import { fill } from "../text/fill.js";
import { cleanPath, quotePath } from "../text/sanitize.js";
import { fieldsOfObject, objectAccess, otherAccess, systemPermissions } from "./describe-access.js";
import { describeComponent } from "./describe-component.js";
import type { ExplainedPermission, ExplainType, Explanation } from "./explanation.js";
import { findComponent } from "./find-component.js";

export interface ExplainRequest {
  name: string;
  type?: ExplainType | undefined;
  /** List all fields of this object. */
  object?: string | undefined;
}

/** Say what one permission set, group or profile gives, from the files alone. */
export async function explain(
  snapshot: Snapshot,
  { name, type, object }: ExplainRequest,
): Promise<Explanation> {
  const { config, broken } = await loadConfig(snapshot);
  snapshot.maxFileBytes = maxFileBytes(config);
  const namespace = await loadNamespace(snapshot);
  const files = accessFiles(snapshot.entries.keys(), namespace);
  // No other component needs the other profiles, so they are not read.
  const neededFiles = files.filter((file) => file.kind !== "profile" || nameKey(file.name) === nameKey(name));
  const access = withoutNamespaceInGroups(await loadAccess(snapshot, neededFiles), namespace);

  const component = findComponent(access, name, type, namespace);
  const { about, grants, files: usedFiles, notes } = describeComponent(component, access);
  const fields = fieldsIn(grants);
  const classified = await loadClassifiedFields(snapshot, files, fields);
  const whySensitive = sensitiveFieldTest(config, classified.fields);
  const isSensitive = (field: string) => whySensitive(field) !== undefined;

  const permissions = systemPermissions(grants);
  const objects = objectAccess(grants, isSensitive, object);
  const objectFields =
    object === undefined ? { shown: [], notShown: 0 } : fieldsOfObject(grants, isSensitive, object);
  const others = otherAccess(grants);
  return {
    type: component.type,
    name: about.name,
    files: [...usedFiles].map(cleanPath).sort(compareText),
    license: about.license,
    isGuest: about.isGuest,
    sessionBased: about.sessionBased,
    systemPermissions: permissions,
    objects: objects.shown,
    fields: objectFields.shown,
    otherAccess: others.shown,
    includes: about.includes,
    inGroups: about.inGroups,
    muted: about.muted,
    notShown: objects.notShown + objectFields.notShown + others.notShown,
    notes: [
      ...(broken ? [EXPLANATION.projectSettingsBroken] : []),
      ...notes,
      ...unreadFileNotes(access, usedFiles),
      ...classified.problems.map(({ file }) =>
        fill(EXPLANATION.unreadClassification, { file: quotePath(file) }),
      ),
      ...allRecordsNotes(permissions),
    ].sort(compareText),
  };
}

function unreadFileNotes(access: LoadedAccess, usedFiles: ReadonlySet<string>): string[] {
  return problemsIn(access)
    .filter(({ file }) => usedFiles.has(file))
    .map(({ file, reason }) => fill(EXPLANATION.unreadFile, { file: quotePath(file), problem: reason }));
}

/** The list of objects alone would make these two permissions look harmless. */
function allRecordsNotes(permissions: readonly ExplainedPermission[]): string[] {
  const names = new Set(permissions.map(({ name }) => nameKey(name)));
  if (names.has("modifyalldata")) return [EXPLANATION.modifyAllData];
  if (names.has("viewalldata")) return [EXPLANATION.viewAllData];
  return [];
}
