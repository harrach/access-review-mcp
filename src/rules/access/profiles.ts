import { isForGuests } from "../../metadata/container.js";
import { type AccessChanges, type AccessComparison, NO_GRANTS, noChanges, notCovered } from "./comparison.js";
import { grantFindings } from "./grant-findings.js";
import { ruleForGrant } from "./rule-for-grant.js";

export function reviewProfiles({ before, after, isSensitive }: AccessComparison): AccessChanges {
  const changes = noChanges();
  for (const [key, profile] of after.profiles) {
    const old = before.profiles.get(key);
    const oldGrants = old?.grants ?? NO_GRANTS;
    const forGuests = isForGuests(old) || isForGuests(profile);

    const gained = [...notCovered(profile.grants, oldGrants).values()];
    const newGrants = gained.map((grant) => ({ grant, rule: ruleForGrant(grant, forGuests, isSensitive) }));
    changes.findings.push(...grantFindings({ type: "Profile", name: profile.name }, newGrants, isSensitive));

    for (const grantKey of notCovered(oldGrants, profile.grants).keys()) {
      if (profile.denied.has(grantKey)) changes.removed += 1;
      else changes.missingFromProfiles += 1;
    }
  }
  return changes;
}
