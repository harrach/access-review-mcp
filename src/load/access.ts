import { type AccessFile, filesOfKind } from "../metadata/classify.js";
import type { Container } from "../metadata/container.js";
import type { PermissionSetGroup } from "../metadata/group.js";
import type { Snapshot } from "../source/snapshot.js";
import { loadContainers } from "./containers.js";
import { loadGroups } from "./groups.js";
import type { Loaded, Problem } from "./read-files.js";

/** Everything that gives access to users, as it is in the files. */
export interface LoadedAccess {
  permissionSets: Loaded<Container>;
  mutingSets: Loaded<Container>;
  groups: Loaded<PermissionSetGroup>;
  profiles: Loaded<Container>;
}

/** Load the permission sets, muting permission sets, groups and profiles in these files. */
export async function loadAccess(snapshot: Snapshot, files: readonly AccessFile[]): Promise<LoadedAccess> {
  const [permissionSets, mutingSets, groups, profiles] = await Promise.all([
    loadContainers(snapshot, filesOfKind(files, "permissionSet", "permissionSetPart")),
    loadContainers(snapshot, filesOfKind(files, "mutingPermissionSet")),
    loadGroups(snapshot, filesOfKind(files, "permissionSetGroup")),
    loadContainers(snapshot, filesOfKind(files, "profile")),
  ]);
  return { permissionSets, mutingSets, groups, profiles };
}

/** All files that could not be used. */
export function problemsIn({ permissionSets, mutingSets, groups, profiles }: LoadedAccess): Problem[] {
  return [permissionSets, mutingSets, groups, profiles].flatMap(({ problems }) => problems);
}
