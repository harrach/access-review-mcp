import { describeGrants } from "../access/describe-grants.js";
import { type GroupAccess, groupAccess } from "../access/group-access.js";
import type { LoadedAccess } from "../load/access.js";
import { type Container, type ContainerType, isForGuests } from "../metadata/container.js";
import type { PermissionSetGroup } from "../metadata/group.js";
import { nameKey } from "../metadata/names.js";
import { compareText } from "../text/compare.js";
import { cleanAccess, cleanName, quoteName } from "../text/sanitize.js";
import type { ExplainableGrant } from "./describe-access.js";
import type { Explanation, MutedAccess } from "./explanation.js";
import type { Component } from "./find-component.js";

/** What is special about one type of container, and easy to misunderstand. */
const TYPE_NOTES: Partial<Record<ContainerType, string>> = {
  MutingPermissionSet:
    "This is a muting permission set. The access in this list is taken away from the groups that use it.",
  Profile:
    "A retrieved profile can be incomplete. It contains only entries for the components that were retrieved with it.",
};

/** A component and its rights, before the rights are put into lists. */
export interface DescribedComponent {
  about: Pick<
    Explanation,
    "name" | "license" | "isGuest" | "sessionBased" | "includes" | "inGroups" | "muted"
  >;
  grants: ExplainableGrant[];
  /** Paths of all files that the answer depends on. */
  files: Set<string>;
  notes: string[];
}

export function describeComponent(component: Component, access: LoadedAccess): DescribedComponent {
  return component.type === "PermissionSetGroup"
    ? describeGroup(component.group, access)
    : describeContainer(component.type, component.container, access);
}

function describeContainer(
  type: ContainerType,
  container: Container,
  access: LoadedAccess,
): DescribedComponent {
  const note = TYPE_NOTES[type];
  return {
    about: {
      name: cleanName(container.name),
      license: container.license === undefined ? null : cleanName(container.license),
      isGuest: isForGuests(container),
      sessionBased: container.sessionBased,
      includes: [],
      inGroups: type === "PermissionSet" ? groupsWith(container, access) : [],
      muted: [],
    },
    grants: [...container.grants.values()],
    files: new Set(container.files),
    notes: note ? [note] : [],
  };
}

function groupsWith(permissionSet: Container, { groups }: LoadedAccess): string[] {
  const key = nameKey(permissionSet.name);
  return [...groups.items.values()]
    .filter((group) => group.permissionSets.some(({ name }) => nameKey(name) === key))
    .map(({ name }) => cleanName(name))
    .sort(compareText);
}

function describeGroup(
  group: PermissionSetGroup,
  { permissionSets, mutingSets }: LoadedAccess,
): DescribedComponent {
  const access = groupAccess(group, permissionSets.items, mutingSets.items);
  const members = [
    ...group.permissionSets.map(({ name }) => permissionSets.items.get(nameKey(name))),
    ...group.mutingSets.map(({ name }) => mutingSets.items.get(nameKey(name))),
  ];
  return {
    about: {
      name: cleanName(group.name),
      license: null,
      isGuest: false,
      sessionBased: group.sessionBased,
      includes: group.permissionSets.map(({ name }) => cleanName(name)).sort(compareText),
      inGroups: [],
      muted: mutedAccess(access),
    },
    grants: [...access.grants.values()],
    files: new Set([group.file, ...members.flatMap((member) => member?.files ?? [])]),
    notes: missingMemberNotes(access),
  };
}

function mutedAccess({ muted }: GroupAccess): MutedAccess[] {
  const byMutingSet = Map.groupBy(muted.values(), ({ mutedBy }) => mutedBy);
  return [...byMutingSet]
    .flatMap(([mutedBy, grants]) =>
      describeGrants(grants).map((access) => ({ access: cleanAccess(access), mutedBy: cleanName(mutedBy) })),
    )
    .sort((a, b) => compareText(a.access, b.access) || compareText(a.mutedBy, b.mutedBy));
}

function missingMemberNotes({ missingSets, missingMutingSets }: GroupAccess): string[] {
  return [
    ...missingSets.map(
      ({ name }) =>
        `Permission set ${quoteName(name)} is in the group but not in the project, so its access is missing here.`,
    ),
    ...missingMutingSets.map(
      ({ name }) =>
        `Muting permission set ${quoteName(name)} is not in the project, so its effect is missing here.`,
    ),
  ];
}
