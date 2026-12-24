import type { ApexSource } from "../metadata/apex.js";
import type { Finding } from "./catalog.js";
import { finding } from "./finding.js";

/** One Apex file in one project state. */
export interface ApexFile {
  file: string;
  source: ApexSource;
  /** API version from the -meta.xml file, if it is known. */
  apiVersion?: number;
}

/** From this version on, a class without a declaration runs "with sharing". */
const SAFE_DEFAULT_VERSION = 67;

const hasSafeDefault = (file: ApexFile): boolean => (file.apiVersion ?? 0) >= SAFE_DEFAULT_VERSION;

export function reviewApex(before: ApexFile | undefined, after: ApexFile): Finding[] {
  if (after.source.isTest) return [];
  const findings: Finding[] = [];
  const old = new Map(before?.source.classes.map((entry) => [entry.name.toLowerCase(), entry]));

  for (const entry of after.source.classes) {
    const was = old.get(entry.name.toLowerCase());
    const at = { file: after.file, line: entry.line, type: "ApexClass", name: entry.name };

    if (entry.sharing === "without") {
      if (was?.sharing === "without") continue;
      findings.push(
        finding({
          ...at,
          rule: "APX-01",
          access: ["all records, without sharing rules"],
          reason: `${was ? "The class was not `without sharing` before." : "The class is new."} Its code can reach records that the user is not allowed to see.`,
        }),
      );
      continue;
    }

    // Small helper classes inside another class are normal without a declaration.
    if (entry.sharing !== "none" || !entry.isOuter) continue;
    const safeNow = hasSafeDefault(after);
    const lostSafeDefault =
      was?.sharing === "none" && before !== undefined && hasSafeDefault(before) && !safeNow;
    if (was?.sharing === "none" && !lostSafeDefault) continue;

    const what = lostSafeDefault
      ? "The API version is now lower than 67.0, and the class has no sharing declaration."
      : was
        ? "The sharing declaration was removed."
        : "The class is new and has no sharing declaration.";
    const effect = safeNow
      ? "In this API version it runs `with sharing`, but only because of the version."
      : after.apiVersion === undefined
        ? "Its API version is not in the files, so it is not clear if sharing rules apply."
        : "In this API version it depends on the caller if sharing rules apply.";
    findings.push(
      finding({
        ...at,
        rule: safeNow ? "APX-03" : "APX-02",
        access: [safeNow ? "records of the user, by default" : "possibly all records"],
        reason: `${what} ${effect}`,
      }),
    );
  }
  return findings;
}
