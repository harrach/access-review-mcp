import type { Grant } from "./grant.js";

export type ContainerType = "PermissionSet" | "MutingPermissionSet" | "Profile";

/** A permission set, muting permission set or profile, put together from all its files. */
export interface Container {
  type: ContainerType;
  name: string;
  /** The main file, used when a finding has no better place to point to. */
  file: string;
  files: string[];
  mainFiles: number;
  license?: string;
  /** Session-based: the access works only after the user activates it. */
  sessionBased: boolean;
  sessionLine?: number;
  grants: Map<string, Grant>;
  /** Rights that the file sets to false. */
  denied: Set<string>;
  /** True when at least one file could not be read. */
  broken: boolean;
}

export type ContainerMap = ReadonlyMap<string, Container>;

export function emptyContainer(type: ContainerType, name: string, file: string): Container {
  return {
    type,
    name,
    file,
    files: [],
    mainFiles: 0,
    sessionBased: false,
    grants: new Map(),
    denied: new Set(),
    broken: false,
  };
}

/** True when the license is for guest users, who are not logged in. */
export function isForGuests(container: Container | undefined): boolean {
  return /\bguest\b/i.test(container?.license ?? "");
}
