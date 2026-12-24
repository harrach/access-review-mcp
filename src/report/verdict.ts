import { type Finding, SEVERITIES, type Severity } from "../rules/catalog.js";

export const VERDICTS = ["go", "go with fixes", "no-go"] as const;

export type Verdict = (typeof VERDICTS)[number];

export type Counts = Record<Severity, number>;

export function countFindings(findings: readonly Finding[]): Counts {
  const counts = Object.fromEntries(SEVERITIES.map((severity) => [severity, 0])) as Counts;
  for (const { severity } of findings) counts[severity] += 1;
  return counts;
}

/** Any critical finding: no-go. Any high or medium finding: go with fixes. Otherwise: go. */
export function verdictFor(counts: Counts): Verdict {
  if (counts.critical > 0) return "no-go";
  return counts.high > 0 || counts.medium > 0 ? "go with fixes" : "go";
}
