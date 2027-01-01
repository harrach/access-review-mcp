import type { ApexClass, ApexFile } from "../metadata/apex.js";
import { nameKey } from "../metadata/names.js";
import { type Finding, finding } from "./finding.js";

/** From this version on, a class without a declaration runs "with sharing". */
const SAFE_DEFAULT_VERSION = 67;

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
  const whatChanged = old ? "The class was not `without sharing` before." : "The class is new.";
  return [
    finding({
      rule: "APX-01",
      file: file.file,
      line: now.line,
      type: "ApexClass",
      name: now.name,
      access: ["all records, without sharing rules"],
      reason: `${whatChanged} Its code can reach records that the user is not allowed to see.`,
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
      access: [isSafe ? "records of the user, by default" : "possibly all records"],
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
  if (!old) return "The class is new and has no sharing declaration.";
  if (old.sharing !== "none") return "The sharing declaration was removed.";
  const lostSafeDefault = before !== undefined && hasSafeDefault(before) && !hasSafeDefault(after);
  return lostSafeDefault
    ? `The API version is now lower than ${SAFE_DEFAULT_VERSION}.0, and the class has no sharing declaration.`
    : undefined;
}

function effectOfDefault(file: ApexFile): string {
  if (hasSafeDefault(file)) {
    return "In this API version it runs `with sharing`, but only because of the version.";
  }
  return file.apiVersion === undefined
    ? "Its API version is not in the files, so it is not clear if sharing rules apply."
    : "In this API version it depends on the caller if sharing rules apply.";
}

function hasSafeDefault({ apiVersion = 0 }: ApexFile): boolean {
  return apiVersion >= SAFE_DEFAULT_VERSION;
}
