import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { FileProblem } from "../source/errors.js";
import { booleanOf, childrenNamed, type XmlNode } from "../source/xml.js";
import { nameKey } from "./names.js";

export interface Reference {
  name: string;
  line: number;
}

export interface PermissionSetGroup {
  name: string;
  file: string;
  permissionSets: Reference[];
  mutingSets: Reference[];
  sessionBased: boolean;
  sessionLine?: number;
  broken: boolean;
}

function references(root: XmlNode, tag: string): Reference[] {
  return childrenNamed(root, tag).map((node) => {
    const name = node.text.trim();
    if (!name) throw new FileProblem(FILE_PROBLEMS.groupEntryWithoutName, node.line);
    return { name, line: node.line };
  });
}

export function emptyGroup(name: string, file: string): PermissionSetGroup {
  return { name, file, permissionSets: [], mutingSets: [], sessionBased: false, broken: false };
}

export function readGroup(name: string, file: string, root: XmlNode): PermissionSetGroup {
  const group = emptyGroup(name, file);
  group.permissionSets = references(root, "permissionSets");
  group.mutingSets = references(root, "mutingPermissionSets");
  for (const session of childrenNamed(root, "hasActivationRequired")) {
    group.sessionLine = session.line;
    group.sessionBased = booleanOf(session);
  }
  return group;
}

/** The same group in two packages: assume the wider access of the two. */
export function widerGroup(group: PermissionSetGroup, other: PermissionSetGroup): PermissionSetGroup {
  const mutedByOther = new Set(other.mutingSets.map(({ name }) => nameKey(name)));
  return {
    ...group,
    permissionSets: [...group.permissionSets, ...other.permissionSets],
    mutingSets: group.mutingSets.filter(({ name }) => mutedByOther.has(nameKey(name))),
    sessionBased: group.sessionBased && other.sessionBased,
  };
}
