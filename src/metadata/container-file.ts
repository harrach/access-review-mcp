import { booleanOf, childNamed, childText, type XmlNode } from "../source/xml.js";
import { type EntryRight, readAccessEntry } from "./access-entries.js";
import { type Container, emptyContainer } from "./container.js";
import { grantKey } from "./grant.js";

/** Add the content of a main file, which has all entries of a permission set or profile. */
export function addMainFile(container: Container, file: string, root: XmlNode): void {
  const isCopy = container.mainFiles > 0;
  if (isCopy && container.type === "MutingPermissionSet") keepCommonRights(container, file, root);
  else addAllEntries(container, file, root);
  addActivation(container, root);
}

/**
 * The same muting set in two files: the org uses only the one that is deployed last. Assume the wider
 * access, so mute only the rights that are in both files.
 */
function keepCommonRights(container: Container, file: string, root: XmlNode): void {
  const copy = emptyContainer(container.type, container.name, file);
  addAllEntries(copy, file, root);
  const notInCopy = [...container.grants.keys()].filter((key) => !copy.grants.has(key));
  for (const key of notInCopy) container.grants.delete(key);
  // Findings then show the file that mutes less.
  if (notInCopy.length > 0) container.file = file;
}

/** Add one file of a split permission set. The folder says which kind of access it has. */
export function addPartFile(container: Container, file: string, root: XmlNode, folder: string): void {
  if (root.name === container.type) addAllEntries(container, file, root);
  else addRights(container, file, readAccessEntry(folder, root));
}

function addAllEntries(container: Container, file: string, root: XmlNode): void {
  for (const entry of root.children) addRights(container, file, readAccessEntry(entry.name, entry));
  const license = childText(root, "userLicense") ?? childText(root, "license");
  if (license) container.license = license;
}

function addRights(container: Container, file: string, rights: Iterable<EntryRight>): void {
  for (const { kind, target, right, isOn, line } of rights) {
    const key = grantKey(kind, target, right);
    if (!isOn) container.denied.add(key);
    else if (!container.grants.has(key)) {
      container.grants.set(key, { key, kind, target, right, file, line });
    }
  }
}

/** With two main files (the same name in two packages), both must ask for activation. */
function addActivation(container: Container, root: XmlNode): void {
  const node = childNamed(root, "hasActivationRequired");
  const isRequired = node !== undefined && booleanOf(node);
  const isFirstFile = container.mainFiles === 0;
  container.sessionBased = isRequired && (container.sessionBased || isFirstFile);
  if (node) container.sessionLine = node.line;
  container.mainFiles += 1;
}
