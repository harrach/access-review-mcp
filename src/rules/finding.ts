import { SEVERITIES, type Severity } from "../settings/rules/section.js";
import { compareText } from "../text/compare.js";
import { cleanAccess, cleanName, cleanPath } from "../text/sanitize.js";
import { RULES, type RuleId } from "./catalog.js";

const MAX_ACCESS_ENTRIES = 20;
const MAX_GROUPS = 20;

export interface Finding {
  rule: RuleId;
  severity: Severity;
  file: string;
  line: number | null;
  grantedBy: { type: string; name: string };
  /** The new access, for example "Donation__c: view all, modify all". */
  access: string[];
  /** How many entries `access` had before it was shortened. */
  accessCount: number;
  /** Groups whose members get the same access. */
  alsoThrough: string[];
  reason: string;
  fix: string;
}

export interface FindingInput {
  rule: RuleId;
  file: string;
  line: number | null;
  type: string;
  name: string;
  access: readonly string[];
  alsoThrough?: readonly string[];
  /** Written by us. Names from the project must already be clean. */
  reason: string;
  /** Only when the fix of the rule does not fit. */
  fix?: string | undefined;
}

/** The only place that creates findings, so every name from the project is cleaned here. */
export function finding(input: FindingInput): Finding {
  const { severity, fix } = RULES[input.rule];
  return {
    rule: input.rule,
    severity,
    file: cleanPath(input.file),
    line: input.line,
    grantedBy: { type: input.type, name: cleanName(input.name) },
    access: input.access.slice(0, MAX_ACCESS_ENTRIES).map(cleanAccess),
    accessCount: input.access.length,
    alsoThrough: (input.alsoThrough ?? []).slice(0, MAX_GROUPS).map(cleanName),
    reason: input.reason,
    fix: input.fix ?? fix,
  };
}

/** One fixed order, most severe first, so that the same input always gives the same result. */
export function compareFindings(a: Finding, b: Finding): number {
  return (
    SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
    compareText(a.rule, b.rule) ||
    compareText(a.file, b.file) ||
    (a.line ?? 0) - (b.line ?? 0) ||
    compareText(a.grantedBy.name, b.grantedBy.name) ||
    compareText(a.access.join("|"), b.access.join("|")) ||
    compareText(a.reason, b.reason)
  );
}
