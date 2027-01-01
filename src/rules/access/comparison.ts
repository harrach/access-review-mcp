import { covers } from "../../access/covers.js";
import { type GroupAccess, groupAccess } from "../../access/group-access.js";
import type { ContainerMap } from "../../metadata/container.js";
import type { Grant, GrantMap } from "../../metadata/grant.js";
import type { PermissionSetGroup } from "../../metadata/group.js";
import type { Finding } from "../finding.js";
import type { WhySensitive } from "../sensitive.js";

/** Permission sets, groups and profiles of one project state, by name key. */
export interface AccessState {
  permissionSets: ContainerMap;
  mutingSets: ContainerMap;
  groups: ReadonlyMap<string, PermissionSetGroup>;
  profiles: ContainerMap;
}

/** A project state, together with what the members of each group really get. */
export interface EffectiveState extends AccessState {
  groupAccess: ReadonlyMap<string, GroupAccess>;
}

/** Everything that the rules about access need to compare two states. */
export interface AccessComparison {
  before: EffectiveState;
  after: EffectiveState;
  isSensitive: WhySensitive;
}

export interface AccessChanges {
  findings: Finding[];
  /** Rights that permission sets, groups and profiles clearly lose. */
  removed: number;
  /** Rights that are gone from a profile file, without being set to false. */
  missingFromProfiles: number;
  notes: string[];
}

export const NO_GRANTS: GrantMap = new Map();

export function noChanges(): AccessChanges {
  return { findings: [], removed: 0, missingFromProfiles: 0, notes: [] };
}

export function withGroupAccess(state: AccessState): EffectiveState {
  const entries = [...state.groups].map(
    ([key, group]) => [key, groupAccess(group, state.permissionSets, state.mutingSets)] as const,
  );
  return { ...state, groupAccess: new Map(entries) };
}

/** The rights in `grants` that the access in `by` does not include. */
export function notCovered<T extends Grant>(grants: ReadonlyMap<string, T>, by: GrantMap): Map<string, T> {
  return new Map([...grants].filter(([, grant]) => !covers(by, grant)));
}
