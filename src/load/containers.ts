import { isAccessEntry } from "../metadata/access-entries.js";
import type { AccessFile, FileKind } from "../metadata/classify.js";
import { type Container, type ContainerType, emptyContainer } from "../metadata/container.js";
import { addMainFile, addPartFile } from "../metadata/container-file.js";
import { nameKey } from "../metadata/names.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Loaded, readFiles } from "./read-files.js";

const TYPE_BY_KIND: Partial<Record<FileKind, ContainerType>> = {
  permissionSet: "PermissionSet",
  permissionSetPart: "PermissionSet",
  mutingPermissionSet: "MutingPermissionSet",
  profile: "Profile",
};

/** Put permission sets, muting permission sets or profiles together from all their files. */
export async function loadContainers(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<Container>> {
  const items = new Map<string, Container>();
  const problems = await readFiles(
    snapshot,
    files,
    (file, bytes) => {
      const container = containerOf(items, file);
      if (file.kind === "permissionSetPart") {
        const root = parseXml(bytes, [container.type, ...partRoots(file.folder)]);
        addPartFile(container, file.path, root, file.folder);
      } else {
        addMainFile(container, file.path, parseXml(bytes, [container.type]));
      }
    },
    (file) => {
      containerOf(items, file).broken = true;
    },
  );
  return { items, problems };
}

/** The container that the file belongs to. It is added when this is its first file. */
function containerOf(items: Map<string, Container>, file: AccessFile): Container {
  const key = nameKey(file.name);
  const type = TYPE_BY_KIND[file.kind] as ContainerType;
  const container = items.get(key) ?? emptyContainer(type, file.name, file.path);
  if (file.kind !== "permissionSetPart" && container.mainFiles === 0) container.file = file.path;
  container.files.push(file.path);
  items.set(key, container);
  return container;
}

/** The older split format keeps one entry per file: fieldPermissions/X holds a <FieldPermission>. */
function partRoots(folder: string): string[] {
  if (!isAccessEntry(folder)) return [];
  const plural = folder.charAt(0).toUpperCase() + folder.slice(1);
  return [plural, plural.replace(/s$/, ""), plural.replace(/es$/, "")];
}
