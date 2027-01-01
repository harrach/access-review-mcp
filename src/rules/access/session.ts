import { type Finding, finding } from "../finding.js";
import type { Giver } from "./grant-findings.js";

/** A permission set or group that can ask users to activate it in their session. */
interface SessionBased {
  name: string;
  file: string;
  sessionBased: boolean;
  sessionLine?: number;
}

/** Find access that no longer needs to be activated. */
export function sessionFindings(
  type: Giver["type"],
  old: SessionBased | undefined,
  now: SessionBased,
  givesAccess: boolean,
): Finding[] {
  if (!old?.sessionBased || now.sessionBased || !givesAccess) return [];
  return [
    finding({
      rule: "SES-01",
      file: now.file,
      line: now.sessionLine ?? null,
      type,
      name: now.name,
      access: ["all its access, without activation"],
      reason: "Before, users had to activate this access in their session. Now it is always active.",
    }),
  ];
}
