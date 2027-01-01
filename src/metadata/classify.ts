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

const BY_SUFFIX: ReadonlyMap<string, FileKind> = new Map(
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

/** Files that also decide who sees what, but that this version does not read. */
const NOT_CHECKED_BY_SUFFIX: ReadonlyMap<string, string> = new Map(
  Object.entries({
    sharingset: "Sharing set",
    useraccesspolicy: "User access policy",
    network: "Experience Cloud site",
    site: "Site",
    group: "Public group",
    role: "Role",
    queue: "Queue",
    delegategroup: "Delegated administration group",
    connectedapp: "Connected app",
    accountrelationshipsharerule: "Account relationship share rule",
    profilepasswordpolicy: "Profile password policy",
    profilesessionsetting: "Profile session setting",
  }),
);

/** Folders of a split permission set that say what a user sees in the menu, not what a user may open. */
const DISPLAY_ONLY_FOLDERS = new Set(["applicationvisibilities", "recordtypevisibilities", "tabsettings"]);

const SKIPPED_FOLDERS = new Set(["node_modules", ".git", ".sf", ".sfdx"]);

/** Salesforce writes some characters of a name as %XX in the file name. */
function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function skipped(folders: readonly string[]): boolean {
  return folders.some((folder) => SKIPPED_FOLDERS.has(folder));
}

/** Decide from the path alone what a file is. Returns undefined for files we do not need. */
export function classify(path: string): AccessFile | undefined {
  const segments = path.split("/");
  const file = segments.pop() ?? "";
  if (skipped(segments)) return undefined;
  const lower = file.toLowerCase();
  const folder = segments.at(-1) ?? "";
  const above = segments.at(-2) ?? "";
  const make = (kind: FileKind, name: string): AccessFile => ({ path, kind, name: decodeName(name), folder });

  if (lower.endsWith(".cls")) return make("apexClass", file.slice(0, -4));
  if (lower.endsWith(".cls-meta.xml")) return make("apexMeta", file.slice(0, -13));

  const isMeta = lower.endsWith("-meta.xml");
  const stem = isMeta ? file.slice(0, -9) : file;
  const dot = stem.lastIndexOf(".");
  if (dot <= 0) return undefined;
  const suffix = stem.slice(dot + 1).toLowerCase();
  const name = stem.slice(0, dot);

  const kind = BY_SUFFIX.get(suffix);
  if (kind) return make(kind, name);

  if (!isMeta) return undefined;
  if (suffix === "field" && folder.toLowerCase() === "fields" && above)
    return make("field", `${above}.${name}`);

  if (SHARING_RULE_TAGS.some((tag) => tag === folder) && above) return make("sharingRulePart", above);

  // Split permission sets: <Name>/<Name>.classAccesses-meta.xml, <Name>/objectSettings/<Object>... or,
  // in the older form, <Name>/fieldPermissions/<Field>...
  const inPermissionSets = segments.findIndex((segment) => segment.toLowerCase() === "permissionsets");
  if (inPermissionSets >= 0 && segments.length > inPermissionSets + 1) {
    if (DISPLAY_ONLY_FOLDERS.has(folder.toLowerCase())) return undefined;
    const isTopLevel = folder.toLowerCase() === name.toLowerCase();
    const owner = isTopLevel ? folder : segments.length > inPermissionSets + 2 ? above : folder;
    return make("permissionSetPart", owner);
  }
  return undefined;
}

/** The kind of an access file that this version does not read, or undefined. */
export function notCheckedType(path: string): string | undefined {
  const segments = path.split("/");
  const file = (segments.pop() ?? "").toLowerCase();
  if (skipped(segments)) return undefined;
  if (/^destructivechanges(pre|post)?\.xml$/.test(file)) return "Deletion manifest";
  const stem = file.endsWith("-meta.xml") ? file.slice(0, -9) : file;
  const suffix = stem.slice(stem.lastIndexOf(".") + 1);
  if (suffix === "rule") {
    const folder = (segments.at(-1) ?? "").toLowerCase();
    if (folder === "restrictionrules") return "Restriction rule";
    if (folder === "fieldrestrictionrules") return "Field restriction rule";
    return undefined;
  }
  if (stem === "sharing.settings") return "Sharing settings";
  if (stem === "security.settings") return "Security settings";
  return NOT_CHECKED_BY_SUFFIX.get(suffix);
}
