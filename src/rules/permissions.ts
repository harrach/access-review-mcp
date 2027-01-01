import { nameKey } from "../metadata/names.js";
import { CRITICAL_PERMISSIONS, HIGH_PERMISSIONS } from "../settings/rules/system-permissions.js";

/** From strongest to weakest. */
export const STRENGTHS = ["critical", "high", "normal"] as const;

export type Strength = (typeof STRENGTHS)[number];

const MEANING_BY_KEY: ReadonlyMap<string, string> = new Map(
  Object.entries(CRITICAL_PERMISSIONS).map(([name, meaning]) => [nameKey(name), meaning]),
);

const HIGH_KEYS: ReadonlySet<string> = new Set(HIGH_PERMISSIONS.map(nameKey));

export function strengthOf(permission: string): Strength {
  const key = nameKey(permission);
  if (MEANING_BY_KEY.has(key)) return "critical";
  return HIGH_KEYS.has(key) ? "high" : "normal";
}

/** What a critical permission lets a user do, for example "see every record". */
export function meaningOf(permission: string): string | undefined {
  return MEANING_BY_KEY.get(nameKey(permission));
}
