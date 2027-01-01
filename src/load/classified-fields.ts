import type { AccessFile } from "../metadata/classify.js";
import type { Grant } from "../metadata/grant.js";
import { nameKey, objectOfField } from "../metadata/names.js";
import { classifiedFieldsOfObject, isClassifiedField } from "../metadata/objects.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Problem, readFiles } from "./read-files.js";

export interface ClassifiedFields {
  /** Name keys of fields whose own classification says that they are sensitive. */
  fields: Set<string>;
  problems: Problem[];
}

/** Name keys of all fields that these rights open. */
export function fieldsIn(grants: readonly Grant[]): Set<string> {
  return new Set(grants.filter(({ kind }) => kind === "field").map(({ target }) => nameKey(target)));
}

/** Read the classification only of the fields that somebody has access to. */
export async function loadClassifiedFields(
  snapshot: Snapshot,
  files: readonly AccessFile[],
  wantedFields: ReadonlySet<string>,
): Promise<ClassifiedFields> {
  const fields = new Set<string>();
  const problems = await readFiles(snapshot, filesWithFields(files, wantedFields), (file, bytes) => {
    if (file.kind === "field") {
      if (isClassifiedField(parseXml(bytes, ["CustomField"]))) fields.add(nameKey(file.name));
      return;
    }
    const root = parseXml(bytes, ["CustomObject"]);
    for (const field of classifiedFieldsOfObject(file.name, root)) fields.add(nameKey(field));
  });
  return { fields, problems };
}

/** In the source format, each field has its own file. In the metadata format, fields are in the object file. */
function filesWithFields(files: readonly AccessFile[], fields: ReadonlySet<string>): AccessFile[] {
  const objects = new Set([...fields].map(objectOfField));
  return files.filter(({ kind, name, path }) => {
    if (kind === "field") return fields.has(nameKey(name));
    const isSourceFormat = path.toLowerCase().endsWith("-meta.xml");
    return kind === "object" && !isSourceFormat && objects.has(nameKey(name));
  });
}
