import type { ObjectAccess, SharingDefault } from "../metadata/objects.js";
import { OWD } from "../settings/rules/owd.js";
import { fill } from "../text/fill.js";
import { quoteName } from "../text/sanitize.js";
import type { RuleId } from "./catalog.js";
import { type Finding, finding } from "./finding.js";

const { messages } = OWD;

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

const MORE_THAN_ANY_RANK = 99;

type Side = "internal" | "external";

const USERS: Readonly<Record<Side, string>> = {
  internal: messages.internalUsers,
  external: messages.externalUsers,
};

const rankOf = (value: string): number | undefined => RANK.get(value.toLowerCase());

/** With the same object in two packages, the most open value counts. A value we cannot rank counts first. */
function widest(values: readonly SharingDefault[]): SharingDefault | undefined {
  const rank = ({ value }: SharingDefault) => rankOf(value) ?? MORE_THAN_ANY_RANK;
  return values.toSorted((a, b) => rank(b) - rank(a))[0];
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
  return [...after]
    .filter(([, object]) => !object.broken)
    .flatMap(([key, object]) => [
      ...reviewSide("internal", before.get(key), object),
      ...reviewSide("external", before.get(key), object),
    ]);
}

function reviewSide(side: Side, before: ObjectAccess | undefined, after: ObjectAccess): Finding[] {
  const old = widest(before?.[side] ?? []);
  const now = widest(after[side]);
  const change = compareDefault(old?.value, now?.value, before === undefined);
  if (!change) return [];
  return [
    finding({
      rule: ruleFor(change, side),
      file: now?.file ?? after.file,
      line: now?.line ?? null,
      type: "CustomObject",
      name: after.name,
      access: [fill(messages.access, { users: USERS[side], value: now?.value ?? messages.notInFiles })],
      reason: fill(messages[change], {
        users: USERS[side],
        from: describeDefault(old),
        to: describeDefault(now),
      }),
    }),
  ];
}

function ruleFor(change: Change, side: Side): RuleId {
  if (change !== "wider") return "OWD-03";
  return side === "external" ? "OWD-01" : "OWD-02";
}

function describeDefault(value: SharingDefault | undefined): string {
  return value ? quoteName(value.value) : messages.notInFiles;
}
