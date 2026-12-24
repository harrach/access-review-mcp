import { cleanAccess, cleanName, cleanPath } from "../report/sanitize.js";
import { type Finding, RULES, type RuleId } from "./catalog.js";

const MAX_ACCESS_ENTRIES = 20;
const MAX_GROUPS = 20;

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
