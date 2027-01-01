import { NOT_CHECKED_TYPES } from "../settings/texts/names.js";
import { withoutNamespace } from "./names.js";

export type FileKind =
  | "permissionSet"
  | "permissionSetPart"
  | "mutingPermissionSet"
  | "permissionSetGroup"
  | "profile"
  | "sharingRules"
  | "sharingRulePart"
  | "object"
  | "field"
  | "apexClass"
  | "apexMeta";

export interface AccessFile {
  path: string;
  kind: FileKind;
  /** Component name: permission set, profile, object, class, or Object.Field. */
  name: string;
  /** Name of the folder that a split part is in, for example "fieldPermissions". */
  folder: string;
}

const META_ENDING = "-meta.xml";
const APEX_ENDING = ".cls";

const KIND_BY_SUFFIX: ReadonlyMap<string, FileKind> = new Map(
  Object.entries({
    permissionset: "permissionSet",
    mutingpermissionset: "mutingPermissionSet",
    permissionsetgroup: "permissionSetGroup",
    profile: "profile",
    sharingrules: "sharingRules",
    object: "object",
  }),
);

export const SHARING_RULE_TAGS = [
  "sharingCriteriaRules",
  "sharingGuestRules",
  "sharingOwnerRules",
  "sharingTerritoryRules",
] as const;

const NOT_CHECKED_BY_ENDING = namesByKey(NOT_CHECKED_TYPES.byEnding);
const NOT_CHECKED_RULE_BY_FOLDER = namesByKey(NOT_CHECKED_TYPES.ruleByFolder);
const NOT_CHECKED_SETTINGS = namesByKey(NOT_CHECKED_TYPES.bySettingsFile);

/** With a map, a file name such as "constructor" cannot match a built-in property. */
function namesByKey(names: Readonly<Record<string, string>>): ReadonlyMap<string, string> {
  return new Map(Object.entries(names));
}

/** Folders of a split permission set that say what a user sees in the menu, not what a user may open. */
const DISPLAY_ONLY_FOLDERS = new Set(["applicationvisibilities", "recordtypevisibilities", "tabsettings"]);

const SKIPPED_FOLDERS = new Set(["node_modules", ".git", ".sf", ".sfdx"]);

/** The kinds that a group connects by name. */
export const PERMISSION_KINDS: readonly FileKind[] = [
  "permissionSet",
  "permissionSetPart",
  "mutingPermissionSet",
  "permissionSetGroup",
];

/** All files of the kinds that we read. The namespace is the one of the project itself. */
export function accessFiles(paths: Iterable<string>, namespace?: string): AccessFile[] {
  return [...paths]
    .flatMap((path) => classify(path) ?? [])
    .map((file) =>
      PERMISSION_KINDS.includes(file.kind) ? { ...file, name: withoutNamespace(file.name, namespace) } : file,
    );
}

export function filesOfKind(files: readonly AccessFile[], ...kinds: readonly FileKind[]): AccessFile[] {
  return files.filter(({ kind }) => kinds.includes(kind));
}

/** Decide from the path alone what a file is. Returns undefined for files we do not need. */
export function classify(path: string): AccessFile | undefined {
  const { folders, file } = splitPath(path);
  if (isSkipped(folders)) return undefined;
  const found = classifyApex(file) ?? classifyMetadata(folders, file);
  if (!found) return undefined;
  return { path, kind: found.kind, name: decodeName(found.name), folder: folders.at(-1) ?? "" };
}

/** The kind of an access file that this version does not read, or undefined. */
export function notCheckedType(path: string): string | undefined {
  const { folders, file } = splitPath(path);
  if (isSkipped(folders)) return undefined;
  const lower = file.toLowerCase();
  if (/^destructivechanges(pre|post)?\.xml$/.test(lower)) return NOT_CHECKED_TYPES.deletionManifest;
  const stem = withoutEnding(lower, META_ENDING);
  const suffix = stem.slice(stem.lastIndexOf(".") + 1);
  if (suffix === "rule") return NOT_CHECKED_RULE_BY_FOLDER.get((folders.at(-1) ?? "").toLowerCase());
  return NOT_CHECKED_SETTINGS.get(stem) ?? NOT_CHECKED_BY_ENDING.get(suffix);
}

type KindAndName = Pick<AccessFile, "kind" | "name">;

function classifyApex(file: string): KindAndName | undefined {
  if (hasEnding(file, APEX_ENDING)) return { kind: "apexClass", name: withoutEnding(file, APEX_ENDING) };
  const metaEnding = `${APEX_ENDING}${META_ENDING}`;
  if (hasEnding(file, metaEnding)) return { kind: "apexMeta", name: withoutEnding(file, metaEnding) };
  return undefined;
}

function classifyMetadata(folders: readonly string[], file: string): KindAndName | undefined {
  const stem = withoutEnding(file, META_ENDING);
  const dot = stem.lastIndexOf(".");
  if (dot <= 0) return undefined;
  const name = stem.slice(0, dot);
  const suffix = stem.slice(dot + 1).toLowerCase();

  const kind = KIND_BY_SUFFIX.get(suffix);
  if (kind) return { kind, name };
  return hasEnding(file, META_ENDING) ? classifyPart(folders, name, suffix) : undefined;
}

/** In the source format, one component can be split into many files. Then the folders decide. */
function classifyPart(folders: readonly string[], name: string, suffix: string): KindAndName | undefined {
  const folder = folders.at(-1) ?? "";
  const above = folders.at(-2) ?? "";
  if (suffix === "field" && folder.toLowerCase() === "fields" && above) {
    return { kind: "field", name: `${above}.${name}` };
  }
  if (SHARING_RULE_TAGS.some((tag) => tag === folder) && above) {
    return { kind: "sharingRulePart", name: above };
  }
  const permissionSet = permissionSetOfPart(folders, name);
  return permissionSet === undefined ? undefined : { kind: "permissionSetPart", name: permissionSet };
}

/**
 * Split permission sets: <Name>/<Name>.classAccesses-meta.xml, <Name>/objectSettings/<Object>... or,
 * in the older form, <Name>/fieldPermissions/<Field>...
 */
function permissionSetOfPart(folders: readonly string[], name: string): string | undefined {
  const root = folders.findIndex((folder) => folder.toLowerCase() === "permissionsets");
  if (root < 0) return undefined;
  const inside = folders.slice(root + 1);
  const folder = inside.at(-1);
  if (folder === undefined || DISPLAY_ONLY_FOLDERS.has(folder.toLowerCase())) return undefined;
  const isInOwnFolder = folder.toLowerCase() === name.toLowerCase();
  return isInOwnFolder ? folder : (inside.at(-2) ?? folder);
}

function splitPath(path: string): { folders: string[]; file: string } {
  const folders = path.split("/");
  const file = folders.pop() ?? "";
  return { folders, file };
}

function isSkipped(folders: readonly string[]): boolean {
  return folders.some((folder) => SKIPPED_FOLDERS.has(folder));
}

function hasEnding(file: string, ending: string): boolean {
  return file.toLowerCase().endsWith(ending);
}

function withoutEnding(file: string, ending: string): string {
  return hasEnding(file, ending) ? file.slice(0, -ending.length) : file;
}

/** Salesforce writes some characters of a name as %XX in the file name. */
function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
