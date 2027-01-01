import type { ObjectAccess, SharingDefault } from "../metadata/objects.js";
import { quoteName } from "../report/sanitize.js";
import type { Finding } from "./catalog.js";
import { finding } from "./finding.js";

/** Default access levels from closed to open. Other values, such as ControlledByParent, have no fixed place. */
const RANK: ReadonlyMap<string, number> = new Map(
  Object.entries({
    private: 0,
    read: 1,
    readwrite: 2,
    readwritetransfer: 3,
    fullaccess: 4,
  }),
);

const rankOf = (value: string): number | undefined => RANK.get(value.toLowerCase());

/** With the same object in two packages, the most open value counts. A value we cannot rank counts first. */
function widest(values: readonly SharingDefault[]): SharingDefault | undefined {
  return [...values].sort((a, b) => (rankOf(b.value) ?? 99) - (rankOf(a.value) ?? 99))[0];
}

type Change = "wider" | "new" | "unclear";

export function compareDefault(
  before: string | undefined,
  after: string | undefined,
  objectIsNew: boolean,
): Change | undefined {
  if (before?.toLowerCase() === after?.toLowerCase()) return undefined;
  if (after === undefined) return "unclear";
  const now = rankOf(after);
  if (now === 0) return undefined;
  if (before === undefined) {
    if (now !== undefined) return "new";
    // A detail object must use the access of its parent.
    return objectIsNew && after.toLowerCase() === "controlledbyparent" ? undefined : "unclear";
  }
  const old = rankOf(before);
  if (old === undefined || now === undefined) return "unclear";
  return now > old ? "wider" : undefined;
}

export function reviewDefaults(
  before: ReadonlyMap<string, ObjectAccess>,
  after: ReadonlyMap<string, ObjectAccess>,
): Finding[] {
  const findings: Finding[] = [];
  for (const [key, object] of after) {
    const old = before.get(key);
    if (object.broken) continue;
    for (const side of ["internal", "external"] as const) {
      const was = widest(old?.[side] ?? []);
      const is = widest(object[side]);
      const change = compareDefault(was?.value, is?.value, old === undefined);
      if (!change) continue;
      const users = side === "internal" ? "internal users" : "external users (sites and portals)";
      const from = was ? quoteName(was.value) : "not in the files";
      const to = is ? quoteName(is.value) : "not in the files";
      findings.push(
        finding({
          rule: change !== "wider" ? "OWD-03" : side === "external" ? "OWD-01" : "OWD-02",
          file: is?.file ?? object.file,
          line: is?.line ?? null,
          type: "CustomObject",
          name: object.name,
          access: [`default access for ${users}: ${is?.value ?? to}`],
          reason: reasonFor(change, users, from, to),
        }),
      );
    }
  }
  return findings;
}

function reasonFor(change: Change, users: string, from: string, to: string): string {
  if (change === "wider")
    return `The default access for ${users} changes from ${from} to ${to}. It applies to all records.`;
  if (change === "new")
    return `The default access for ${users} is ${to}, and it was not in the files before. It applies to all records.`;
  return `The default access for ${users} changes from ${from} to ${to}. The files do not show if that is more or less access.`;
}
