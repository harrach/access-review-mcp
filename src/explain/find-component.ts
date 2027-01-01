import type { LoadedAccess } from "../load/access.js";
import type { Container, ContainerType } from "../metadata/container.js";
import type { PermissionSetGroup } from "../metadata/group.js";
import { nameKey, withoutNamespace } from "../metadata/names.js";
import { UserError } from "../source/errors.js";
import type { ExplainType } from "./explanation.js";

export type Component =
  { type: ContainerType; container: Container } | { type: "PermissionSetGroup"; group: PermissionSetGroup };

/** Find the one component with this name. Different types can have the same name. */
export function findComponent(
  { permissionSets, mutingSets, groups, profiles }: LoadedAccess,
  name: string,
  type: ExplainType | undefined,
  namespace: string | undefined,
): Component {
  const key = nameKey(withoutNamespace(name, namespace));
  const group = groups.items.get(key);
  const sameName: Component[] = [
    ...containerWithType("PermissionSet", permissionSets.items.get(key)),
    ...(group ? [{ type: "PermissionSetGroup" as const, group }] : []),
    ...containerWithType("Profile", profiles.items.get(nameKey(name))),
    ...containerWithType("MutingPermissionSet", mutingSets.items.get(key)),
  ];
  const found = sameName.filter((component) => type === undefined || component.type === type);
  const [first] = found;
  if (!first) {
    throw new UserError(
      "The project has no permission set, group or profile with that name. Use the API name, which is the file name without its ending.",
    );
  }
  if (found.length > 1) {
    throw new UserError(
      `More than one component has that name: ${found.map((component) => component.type).join(", ")}. Set "type".`,
    );
  }
  return first;
}

function containerWithType(type: ContainerType, container: Container | undefined): Component[] {
  return container ? [{ type, container }] : [];
}
