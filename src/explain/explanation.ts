import type { Strength } from "../rules/permissions.js";

/** The components that can be explained. */
export const EXPLAIN_TYPES = [
  "PermissionSet",
  "PermissionSetGroup",
  "Profile",
  "MutingPermissionSet",
] as const;

export type ExplainType = (typeof EXPLAIN_TYPES)[number];

export interface ExplainedPermission {
  name: string;
  strength: Strength;
  meaning: string | null;
  from: string[];
}

export interface ExplainedObject {
  object: string;
  rights: string[];
  fieldsRead: number;
  fieldsEdit: number;
  sensitiveFields: string[];
  /** For groups: the permission sets that give this access. */
  from: string[];
}

export interface ExplainedField {
  field: string;
  right: "read" | "edit";
  sensitive: boolean;
}

export interface MutedAccess {
  access: string;
  mutedBy: string;
}

export interface Explanation {
  type: ExplainType;
  name: string;
  files: string[];
  license: string | null;
  isGuest: boolean;
  sessionBased: boolean;
  systemPermissions: ExplainedPermission[];
  objects: ExplainedObject[];
  /** Only filled when the caller asks for one object. */
  fields: ExplainedField[];
  otherAccess: string[];
  includes: string[];
  inGroups: string[];
  muted: MutedAccess[];
  notShown: number;
  notes: string[];
}
