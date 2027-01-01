import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "../source/errors.js";
import { booleanOf, childNamed, childText, type XmlNode } from "../source/xml.js";
import type { GrantKind, ObjectRight } from "./grant.js";

/** One right that an access entry switches on or off. */
export interface EntryRight {
  kind: GrantKind;
  target: string;
  right: string;
  isOn: boolean;
  line: number;
}

/** Gives the rights one by one, so that the rights before a broken value are not lost. */
type EntryReader = (entry: XmlNode) => Iterable<EntryRight>;

/** Much longer than Salesforce allows. A longer name is a mistake or an attack. */
const MAX_NAME_LENGTH = 500;

const OBJECT_FLAGS: ReadonlyArray<readonly [tag: string, right: ObjectRight]> = [
  ["allowRead", "read"],
  ["allowCreate", "create"],
  ["allowEdit", "edit"],
  ["allowDelete", "delete"],
  ["viewAllRecords", "view all"],
  ["modifyAllRecords", "modify all"],
  ["viewAllFields", "view all fields"],
];

/** How to read each element of a permission set or profile that gives access. */
const ENTRY_READERS: ReadonlyMap<string, EntryReader> = new Map(
  Object.entries({
    userPermissions: namedAccess("system", "name"),
    classAccesses: namedAccess("apexClass", "apexClass"),
    pageAccesses: namedAccess("page", "apexPage"),
    flowAccesses: namedAccess("flow", "flow"),
    customPermissions: namedAccess("customPermission", "name"),
    externalCredentialPrincipalAccesses: namedAccess("externalCredential", "externalCredentialPrincipal"),
    externalDataSourceAccesses: namedAccess("externalDataSource", "externalDataSource"),
    agentAccesses: namedAccess("agent", "agentName"),
    customSettingAccesses: namedAccess("customSetting", "name"),
    customMetadataTypeAccesses: namedAccess("customMetadataType", "name"),
    objectPermissions: objectAccess,
    fieldPermissions: fieldAccess,
    fieldLevelSecurities: fieldAccess,
    dataspaceScopes: dataSpaceAccess,
  }),
);

/** Elements that a split permission set can store in a folder or file of its own. */
export function isAccessEntry(tag: string): boolean {
  return ENTRY_READERS.has(tag);
}

export function readAccessEntry(tag: string, entry: XmlNode): Iterable<EntryRight> {
  const read = ENTRY_READERS.get(tag);
  return read ? read(entry) : unknownAccess(tag, entry);
}

/** An entry that switches one named thing on: <enabled> plus a name. */
function namedAccess(kind: GrantKind, nameTag: string): EntryReader {
  return function* (entry) {
    const enabled = childNamed(entry, "enabled");
    if (!enabled) throw new FileProblem(FILE_PROBLEMS.entryWithoutSwitch, entry.line);
    const isOn = booleanOf(enabled);
    yield { kind, target: requiredName(entry, nameTag), right: "on", isOn, line: entry.line };
  };
}

function* objectAccess(entry: XmlNode): Generator<EntryRight> {
  const target = requiredName(entry, "object");
  for (const [tag, right] of OBJECT_FLAGS) {
    const flag = childNamed(entry, tag);
    if (flag) yield { kind: "object", target, right, isOn: booleanOf(flag), line: flag.line };
  }
}

/** Who can edit a field can also read it, even if the file does not say so. */
function* fieldAccess(entry: XmlNode): Generator<EntryRight> {
  const field = { kind: "field", target: requiredName(entry, "field") } as const;
  const readable = childNamed(entry, "readable");
  const editable = childNamed(entry, "editable");
  const canEdit = editable !== undefined && booleanOf(editable);
  const canRead = readable !== undefined && booleanOf(readable);
  if (editable) yield { ...field, right: "edit", isOn: canEdit, line: editable.line };
  if (readable) yield { ...field, right: "read", isOn: canRead || canEdit, line: readable.line };
  else if (editable && canEdit) yield { ...field, right: "read", isOn: true, line: editable.line };
}

function* dataSpaceAccess(entry: XmlNode): Generator<EntryRight> {
  const dataSpace = { kind: "dataSpace", target: requiredName(entry, "dataspaceScope"), isOn: true } as const;
  yield { ...dataSpace, right: "use", line: entry.line };

  const level = (childText(entry, "dataAccessLevel") ?? "ALL").toUpperCase();
  const line = childNamed(entry, "dataAccessLevel")?.line ?? entry.line;
  if (level !== "NONE") yield { ...dataSpace, right: "read data through a parent", line };
  if (level !== "NONE" && level !== "CONTROLLED_BY_PARENT") {
    yield { ...dataSpace, right: "read all data", line };
  }
  if (childText(entry, "objectAccessLevel")?.toUpperCase() === "ALL_IN_DATASPACE") {
    yield { ...dataSpace, right: "see all objects", line: entry.line };
  }
  for (const child of entry.children) {
    if (/^(view|customize)/.test(child.name) && booleanOf(child)) {
      yield { ...dataSpace, right: child.name, line: child.line };
    }
  }
}

/** New Salesforce versions add new kinds of access. Show any that are switched on. */
function* unknownAccess(tag: string, entry: XmlNode): Generator<EntryRight> {
  const enabled = childNamed(entry, "enabled");
  if (!enabled || !booleanOf(enabled)) return;
  const name = entry.children.find((child) => child !== enabled && child.text.trim() !== "")?.text.trim();
  const target = `${tag} ${name ?? ""}`.trim();
  yield { kind: "other", target, right: "on", isOn: true, line: entry.line };
}

function requiredName(entry: XmlNode, tag: string): string {
  const name = childText(entry, tag);
  if (name === undefined) throw new FileProblem(FILE_PROBLEMS.entryWithoutName, entry.line);
  if (name.length > MAX_NAME_LENGTH) {
    throw new FileProblem(FILE_PROBLEMS.entryNameTooLong, entry.line);
  }
  return name;
}
