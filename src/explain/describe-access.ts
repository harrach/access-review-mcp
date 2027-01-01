import { describeGrants } from "../access/describe-grants.js";
import { type Grant, OBJECT_RIGHTS } from "../metadata/grant.js";
import { nameKey, objectOfField } from "../metadata/names.js";
import { meaningOf, STRENGTHS, strengthOf } from "../rules/permissions.js";
import { compareText } from "../text/compare.js";
import { cleanAccess, cleanName } from "../text/sanitize.js";
import type { ExplainedField, ExplainedObject, ExplainedPermission } from "./explanation.js";

const MAX_OBJECTS = 200;
const MAX_FIELDS = 500;
const MAX_OTHER = 200;

/** A right, and for groups the permission set that it comes from. */
export type ExplainableGrant = Grant & { from?: string };

export type SensitiveTest = (field: string) => boolean;

/** A list for the answer. Very long lists are cut. */
export interface ShortList<T> {
  shown: T[];
  notShown: number;
}

export function systemPermissions(grants: readonly ExplainableGrant[]): ExplainedPermission[] {
  return grants
    .filter(({ kind }) => kind === "system")
    .map((grant) => ({
      name: cleanName(grant.target),
      strength: strengthOf(grant.target),
      meaning: meaningOf(grant.target) ?? null,
      from: sourcesOf([grant]),
    }))
    .sort(
      (a, b) => STRENGTHS.indexOf(a.strength) - STRENGTHS.indexOf(b.strength) || compareText(a.name, b.name),
    );
}

/** One entry per object, or only the object that the caller asks for. */
export function objectAccess(
  grants: readonly ExplainableGrant[],
  isSensitive: SensitiveTest,
  onlyObject: string | undefined,
): ShortList<ExplainedObject> {
  const onObjects = grants.filter(({ kind }) => kind === "object" || kind === "field");
  const byObject = Map.groupBy(onObjects, (grant) => nameKey(objectOf(grant)));
  const objects = [...byObject]
    .filter(([key]) => onlyObject === undefined || key === nameKey(onlyObject))
    .sort(([a], [b]) => compareText(a, b))
    .map(([, entries]) => explainObject(entries, isSensitive));
  return shorten(objects, MAX_OBJECTS);
}

/** All fields of one object that somebody can read or edit. */
export function fieldsOfObject(
  grants: readonly ExplainableGrant[],
  isSensitive: SensitiveTest,
  object: string,
): ShortList<ExplainedField> {
  const onFields = grants.filter(
    ({ kind, target }) => kind === "field" && nameKey(objectOfField(target)) === nameKey(object),
  );
  const fields = [...Map.groupBy(onFields, ({ target }) => nameKey(target))]
    .sort(([a], [b]) => compareText(a, b))
    .map(([key, entries]): ExplainedField => {
      const canEdit = entries.some(({ right }) => right === "edit");
      return {
        field: cleanName(entries.at(-1)?.target ?? key),
        right: canEdit ? "edit" : "read",
        sensitive: isSensitive(key),
      };
    });
  return shorten(fields, MAX_FIELDS);
}

/** Everything that is not a system permission, an object or a field. */
export function otherAccess(grants: readonly ExplainableGrant[]): ShortList<string> {
  const others = grants.filter(({ kind }) => kind !== "system" && kind !== "object" && kind !== "field");
  return shorten(describeGrants(others).map(cleanAccess), MAX_OTHER);
}

function explainObject(entries: readonly ExplainableGrant[], isSensitive: SensitiveTest): ExplainedObject {
  const fields = entries.filter(({ kind }) => kind === "field");
  const rights = new Set(entries.filter(({ kind }) => kind === "object").map(({ right }) => right));
  const sensitive = fields.filter(({ target }) => isSensitive(target));
  const [first] = entries;
  return {
    object: cleanName(first ? objectOf(first) : ""),
    rights: OBJECT_RIGHTS.filter((right) => rights.has(right)),
    fieldsRead: fields.filter(({ right }) => right === "read").length,
    fieldsEdit: fields.filter(({ right }) => right === "edit").length,
    sensitiveFields: describeGrants(sensitive).map(cleanAccess),
    from: sourcesOf(entries),
  };
}

function objectOf({ kind, target }: Grant): string {
  return kind === "field" ? objectOfField(target) : target;
}

/** The permission sets of a group that give these rights. Empty when it is not a group. */
function sourcesOf(grants: readonly ExplainableGrant[]): string[] {
  const names = grants.flatMap(({ from }) => (from === undefined ? [] : [cleanName(from)]));
  return [...new Set(names)].sort(compareText);
}

function shorten<T>(items: readonly T[], max: number): ShortList<T> {
  const shown = items.slice(0, max);
  return { shown, notShown: items.length - shown.length };
}
