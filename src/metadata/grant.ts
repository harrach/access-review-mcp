import { nameKey } from "./names.js";

export type GrantKind =
  | "system"
  | "object"
  | "field"
  | "apexClass"
  | "page"
  | "flow"
  | "customPermission"
  | "externalCredential"
  | "externalDataSource"
  | "agent"
  | "customSetting"
  | "customMetadataType"
  | "dataSpace"
  | "other";

/** One single right, such as "delete on Donation__c". */
export interface Grant {
  key: string;
  kind: GrantKind;
  /** Object, Object.Field, class name, permission name... */
  target: string;
  right: string;
  file: string;
  line: number;
}

export type GrantMap = ReadonlyMap<string, Grant>;

/** Order in which rights are shown. */
export const OBJECT_RIGHTS = [
  "read",
  "create",
  "edit",
  "delete",
  "view all",
  "modify all",
  "view all fields",
] as const;

export type ObjectRight = (typeof OBJECT_RIGHTS)[number];

export function grantKey(kind: GrantKind, target: string, right: string): string {
  return `${kind}|${nameKey(target)}|${right}`;
}
