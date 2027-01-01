import type { AccessFile } from "../metadata/classify.js";
import { nameKey } from "../metadata/names.js";
import { addObjectFile, emptyObjectAccess, type ObjectAccess } from "../metadata/objects.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Loaded, readFiles } from "./read-files.js";

export async function loadObjects(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<ObjectAccess>> {
  const items = new Map<string, ObjectAccess>();
  const problems = await readFiles(
    snapshot,
    files,
    (file, bytes) => addObjectFile(objectOf(items, file), file.path, parseXml(bytes, ["CustomObject"])),
    (file) => {
      objectOf(items, file).broken = true;
    },
  );
  return { items, problems };
}

/** The object that the file belongs to. It is added when this is its first file. */
function objectOf(items: Map<string, ObjectAccess>, file: AccessFile): ObjectAccess {
  const key = nameKey(file.name);
  const object = items.get(key) ?? emptyObjectAccess(file.name, file.path);
  items.set(key, object);
  return object;
}
