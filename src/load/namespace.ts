import { nameKey } from "../metadata/names.js";
import { decodeText } from "../source/decode.js";
import type { Snapshot } from "../source/snapshot.js";
import type { LoadedAccess } from "./access.js";

const PROJECT_FILE = "sfdx-project.json";

/** The namespace of the project, or undefined when it has none or the file cannot be used. */
export async function loadNamespace(snapshot: Snapshot): Promise<string | undefined> {
  const content = (await snapshot.read([PROJECT_FILE])).get(PROJECT_FILE);
  if (!Buffer.isBuffer(content)) return undefined;
  try {
    const project: unknown = JSON.parse(decodeText(content));
    const { namespace } = Object(project) as { namespace?: unknown };
    return typeof namespace === "string" && namespace !== "" ? namespace : undefined;
  } catch {
    return undefined;
  }
}

/**
 * In an org with a namespace, a group names its sets with the namespace ("Acme__Sales"), but the
 * files of these sets do not have it ("Sales"). Use the names of the files, so that they are found.
 */
export function withFileNames(access: LoadedAccess, namespace: string | undefined): LoadedAccess {
  if (namespace === undefined) return access;
  const prefix = `${nameKey(namespace)}__`;
  const { permissionSets, mutingSets, groups } = access;
  const items = [...groups.items].map(
    ([key, group]) =>
      [
        key,
        {
          ...group,
          permissionSets: group.permissionSets.map(fileNameIn(permissionSets.items, prefix)),
          mutingSets: group.mutingSets.map(fileNameIn(mutingSets.items, prefix)),
        },
      ] as const,
  );
  return { ...access, groups: { ...groups, items: new Map(items) } };
}

/** A file that has exactly the name in the group always comes first. */
function fileNameIn(
  items: ReadonlyMap<string, unknown>,
  prefix: string,
): <T extends { name: string }>(reference: T) => T {
  return (reference) => {
    const key = nameKey(reference.name);
    if (items.has(key) || !key.startsWith(prefix)) return reference;
    const name = reference.name.slice(prefix.length);
    return items.has(nameKey(name)) ? { ...reference, name } : reference;
  };
}
