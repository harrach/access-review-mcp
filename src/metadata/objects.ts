import { childNamed, childrenNamed, childText, type XmlNode } from "../source/xml.js";

export interface SharingDefault {
  value: string;
  file: string;
  line: number;
}

/** The parts of an object file that decide access. */
export interface ObjectAccess {
  name: string;
  file: string;
  internal: SharingDefault[];
  external: SharingDefault[];
  broken: boolean;
}

export function emptyObjectAccess(name: string, file: string): ObjectAccess {
  return { name, file, internal: [], external: [], broken: false };
}

/** Add the default access of one file. An object can have files in more than one package. */
export function addObjectFile(object: ObjectAccess, file: string, root: XmlNode): void {
  for (const [tag, list] of [
    ["sharingModel", object.internal],
    ["externalSharingModel", object.external],
  ] as const) {
    const node = childNamed(root, tag);
    if (node?.text.trim()) list.push({ value: node.text.trim(), file, line: node.line });
  }
}

const CLASSIFIED = new Set(["confidential", "restricted", "missioncritical"]);

/** True when the field itself says that its data is sensitive. */
export function isClassifiedField(field: XmlNode): boolean {
  const level = childText(field, "securityClassification")?.replace(/\s+/g, "").toLowerCase();
  return (level !== undefined && CLASSIFIED.has(level)) || childText(field, "complianceGroup") !== undefined;
}

/** Fields that are written inside an object file (metadata format). */
export function classifiedFieldsOfObject(object: string, root: XmlNode): string[] {
  return childrenNamed(root, "fields")
    .filter(isClassifiedField)
    .map((field) => `${object}.${childText(field, "fullName") ?? ""}`);
}
