import type { AccessFile } from "../metadata/classify.js";
import { emptyGroup, type PermissionSetGroup, readGroup, widerGroup } from "../metadata/group.js";
import { nameKey } from "../metadata/names.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Loaded, readFiles } from "./read-files.js";

export async function loadGroups(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<PermissionSetGroup>> {
  const items = new Map<string, PermissionSetGroup>();
  const problems = await readFiles(
    snapshot,
    files,
    (file, bytes) => {
      const key = nameKey(file.name);
      const group = readGroup(file.name, file.path, parseXml(bytes, ["PermissionSetGroup"]));
      const other = items.get(key);
      items.set(key, other ? widerGroup(group, other) : group);
    },
    (file) => {
      items.set(nameKey(file.name), { ...emptyGroup(file.name, file.path), broken: true });
    },
  );
  return { items, problems };
}
