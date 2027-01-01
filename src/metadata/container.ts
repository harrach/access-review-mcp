import { type Grant, type GrantKind, grantKey, type ObjectRight } from "../access/grants.js";
import { booleanOf, childNamed, childText, FileProblem, type XmlNode } from "../source/xml.js";

export type ContainerType = "PermissionSet" | "MutingPermissionSet" | "Profile";

/** A permission set, muting permission set or profile, put together from all its files. */
export interface Container {
  type: ContainerType;
  name: string;
  /** The main file, used when a finding has no better place to point to. */
  file: string;
  files: string[];
  mainFiles: number;
  license?: string;
  /** Session-based: the access works only after the user activates it. */
  sessionBased: boolean;
  sessionLine?: number;
  grants: Map<string, Grant>;
  /** Rights that the file sets to false. */
  denied: Set<string>;
  /** True when at least one file could not be read. */
  broken: boolean;
}

interface NamedAccess {
  kind: GrantKind;
  nameTag: string;
}

/** Elements that switch one named thing on: <enabled> plus a name. */
const NAMED_ACCESS: ReadonlyMap<string, NamedAccess> = new Map(
  Object.entries({
    userPermissions: { kind: "system", nameTag: "name" },
    classAccesses: { kind: "apexClass", nameTag: "apexClass" },
    pageAccesses: { kind: "page", nameTag: "apexPage" },
    flowAccesses: { kind: "flow", nameTag: "flow" },
    customPermissions: { kind: "customPermission", nameTag: "name" },
    externalCredentialPrincipalAccesses: {
      kind: "externalCredential",
      nameTag: "externalCredentialPrincipal",
    },
    externalDataSourceAccesses: { kind: "externalDataSource", nameTag: "externalDataSource" },
    agentAccesses: { kind: "agent", nameTag: "agentName" },
    customSettingAccesses: { kind: "customSetting", nameTag: "name" },
    customMetadataTypeAccesses: { kind: "customMetadataType", nameTag: "name" },
  }),
);

const OBJECT_FLAGS: ReadonlyArray<readonly [tag: string, right: ObjectRight]> = [
  ["allowRead", "read"],
  ["allowCreate", "create"],
  ["allowEdit", "edit"],
  ["allowDelete", "delete"],
  ["viewAllRecords", "view all"],
  ["modifyAllRecords", "modify all"],
  ["viewAllFields", "view all fields"],
];

/** Much longer than Salesforce allows. A longer name is a mistake or an attack. */
const MAX_NAME_LENGTH = 500;

const FIELD_TAGS = new Set(["fieldPermissions", "fieldLevelSecurities"]);

/** Child elements that a split permission set can store in a folder or file of its own. */
export function isContainerPart(folder: string): boolean {
  return (
    NAMED_ACCESS.has(folder) ||
    folder === "objectPermissions" ||
    FIELD_TAGS.has(folder) ||
    folder === "dataspaceScopes"
  );
}

function required(node: XmlNode, tag: string): string {
  const text = childText(node, tag);
  if (text === undefined) throw new FileProblem("An access entry has no name.", node.line);
  if (text.length > MAX_NAME_LENGTH)
    throw new FileProblem("The name in an access entry is too long.", node.line);
  return text;
}

function requiredFlag(node: XmlNode, tag: string): { value: boolean; line: number } {
  const child = childNamed(node, tag);
  if (!child) throw new FileProblem("An access entry does not say if it is on or off.", node.line);
  return { value: booleanOf(child), line: child.line };
}

/** Collects the rights of one file. */
class Reader {
  constructor(
    private readonly container: Container,
    private readonly file: string,
  ) {}

  private set(kind: GrantKind, target: string, right: string, on: boolean, line: number): void {
    const key = grantKey(kind, target, right);
    if (!on) this.container.denied.add(key);
    else if (!this.container.grants.has(key)) {
      this.container.grants.set(key, { key, kind, target, right, file: this.file, line });
    }
  }

  entry(tag: string, node: XmlNode): void {
    const named = NAMED_ACCESS.get(tag);
    if (named) {
      const flag = requiredFlag(node, "enabled");
      this.set(named.kind, required(node, named.nameTag), "on", flag.value, node.line);
    } else if (tag === "objectPermissions") {
      const object = required(node, "object");
      for (const [flagTag, right] of OBJECT_FLAGS) {
        const child = childNamed(node, flagTag);
        if (child) this.set("object", object, right, booleanOf(child), child.line);
      }
    } else if (FIELD_TAGS.has(tag)) {
      const field = required(node, "field");
      const readable = childNamed(node, "readable");
      const editable = childNamed(node, "editable");
      const canEdit = editable ? booleanOf(editable) : false;
      const canRead = readable ? booleanOf(readable) : false;
      if (editable) this.set("field", field, "edit", canEdit, editable.line);
      if (canRead || canEdit) this.set("field", field, "read", true, (readable ?? editable ?? node).line);
      else if (readable) this.set("field", field, "read", false, readable.line);
    } else if (tag === "dataspaceScopes") {
      this.dataSpace(node);
    } else {
      this.unknown(tag, node);
    }
  }

  private dataSpace(node: XmlNode): void {
    const space = required(node, "dataspaceScope");
    const add = (right: string, line: number) => this.set("dataSpace", space, right, true, line);
    add("use", node.line);
    const level = (childText(node, "dataAccessLevel") ?? "ALL").toUpperCase();
    const levelLine = childNamed(node, "dataAccessLevel")?.line ?? node.line;
    if (level !== "NONE") add("read data through a parent", levelLine);
    if (level !== "NONE" && level !== "CONTROLLED_BY_PARENT") add("read all data", levelLine);
    if (childText(node, "objectAccessLevel")?.toUpperCase() === "ALL_IN_DATASPACE")
      add("see all objects", node.line);
    for (const child of node.children) {
      if (/^(view|customize)/.test(child.name) && booleanOf(child)) add(child.name, child.line);
    }
  }

  /** New Salesforce versions add new kinds of access. Show any that are switched on. */
  private unknown(tag: string, node: XmlNode): void {
    const enabled = childNamed(node, "enabled");
    if (!enabled || !booleanOf(enabled)) return;
    const name =
      node.children.find((child) => child !== enabled && child.text.trim() !== "")?.text.trim() ?? "";
    this.set("other", `${tag} ${name}`.trim(), "on", true, node.line);
  }

  whole(root: XmlNode): void {
    for (const child of root.children) this.entry(child.name, child);
    const license = childText(root, "userLicense") ?? childText(root, "license");
    if (license) this.container.license = license;
  }

  /** With two main files (the same name in two packages), both must ask for activation. */
  session(root: XmlNode): void {
    const node = childNamed(root, "hasActivationRequired");
    const required = node ? booleanOf(node) : false;
    this.container.sessionBased = required && (this.container.sessionBased || this.container.mainFiles === 0);
    if (node) this.container.sessionLine = node.line;
    this.container.mainFiles += 1;
  }
}

export function emptyContainer(type: ContainerType, name: string, file: string): Container {
  return {
    type,
    name,
    file,
    files: [],
    mainFiles: 0,
    sessionBased: false,
    grants: new Map(),
    denied: new Set(),
    broken: false,
  };
}

/** Add the content of one file to its permission set or profile. */
export function readContainerFile(
  container: Container,
  file: string,
  root: XmlNode,
  part: { isPart: boolean; folder: string },
): void {
  const reader = new Reader(container, file);
  if (root.name !== container.type) {
    reader.entry(part.folder, root);
    return;
  }
  reader.whole(root);
  if (!part.isPart) reader.session(root);
}
