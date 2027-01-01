import type { ApexClass, ApexFile } from "../metadata/apex.js";
import { nameKey } from "../metadata/names.js";
import { APEX, SAFE_DEFAULT_VERSION } from "../settings/rules/apex.js";
import { fill } from "../text/fill.js";
import { type Finding, finding } from "./finding.js";

const { rules, messages } = APEX;

export function reviewApex(
  before: ReadonlyMap<string, ApexFile>,
  after: ReadonlyMap<string, ApexFile>,
): Finding[] {
  return [...after].flatMap(([key, file]) => reviewFile(before.get(key), file));
}

function reviewFile(before: ApexFile | undefined, after: ApexFile): Finding[] {
  if (after.source.isTest) return [];
  const oldClasses = new Map(before?.source.classes.map((entry) => [nameKey(entry.name), entry]));
  return after.source.classes.flatMap((now) => {
    const old = oldClasses.get(nameKey(now.name));
    if (now.sharing === "without") return withoutSharing(after, old, now);
    // Small helper classes inside another class are normal without a declaration.
    if (now.sharing === "none" && now.isOuter) return undeclaredSharing(before, after, old, now);
    return [];
  });
}

function withoutSharing(file: ApexFile, old: ApexClass | undefined, now: ApexClass): Finding[] {
  if (old?.sharing === "without") return [];
  const whatChanged = old ? messages.changed : messages.new;
  return [
    finding({
      rule: "APX-01",
      file: file.file,
      line: now.line,
      type: "ApexClass",
      name: now.name,
      access: [messages.accessWithoutSharing],
      reason: `${whatChanged} ${rules["APX-01"].reason}`,
    }),
  ];
}

function undeclaredSharing(
  before: ApexFile | undefined,
  after: ApexFile,
  old: ApexClass | undefined,
  now: ApexClass,
): Finding[] {
  const whatChanged = whyUndeclared(before, after, old);
  if (!whatChanged) return [];
  const isSafe = hasSafeDefault(after);
  return [
    finding({
      rule: isSafe ? "APX-03" : "APX-02",
      file: after.file,
      line: now.line,
      type: "ApexClass",
      name: now.name,
      access: [isSafe ? messages.accessByDefault : messages.accessUnclear],
      reason: `${whatChanged} ${effectOfDefault(after)}`,
    }),
  ];
}

/** Undefined when the class was already in the same situation before. */
function whyUndeclared(
  before: ApexFile | undefined,
  after: ApexFile,
  old: ApexClass | undefined,
): string | undefined {
  if (!old) return messages.newUndeclared;
  if (old.sharing !== "none") return messages.declarationRemoved;
  const lostSafeDefault = before !== undefined && hasSafeDefault(before) && !hasSafeDefault(after);
  return lostSafeDefault
    ? fill(messages.versionLowered, { version: String(SAFE_DEFAULT_VERSION) })
    : undefined;
}

function effectOfDefault(file: ApexFile): string {
  if (hasSafeDefault(file)) return rules["APX-03"].reason;
  return file.apiVersion === undefined ? messages.unknownVersion : messages.dependsOnCaller;
}

function hasSafeDefault({ apiVersion = 0 }: ApexFile): boolean {
  return apiVersion >= SAFE_DEFAULT_VERSION;
}
