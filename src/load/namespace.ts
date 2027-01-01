import type { Reference } from "../metadata/group.js";
import { withoutNamespace } from "../metadata/names.js";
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

/** Groups name their sets with the namespace of the project, but `accessFiles` leaves it out. */
export function withoutNamespaceInGroups(access: LoadedAccess, namespace: string | undefined): LoadedAccess {
  const short = (reference: Reference) => ({
    ...reference,
    name: withoutNamespace(reference.name, namespace),
  });
  const items = [...access.groups.items].map(
    ([key, group]) =>
      [
        key,
        {
          ...group,
          permissionSets: group.permissionSets.map(short),
          mutingSets: group.mutingSets.map(short),
        },
      ] as const,
  );
  return { ...access, groups: { ...access.groups, items: new Map(items) } };
}
