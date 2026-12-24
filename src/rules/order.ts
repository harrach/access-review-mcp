import { type Finding, SEVERITIES } from "./catalog.js";

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** One fixed order, so that the same input always gives the same result. */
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
