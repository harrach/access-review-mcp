import { APEX } from "../settings/rules/apex.js";
import { CHECKS } from "../settings/rules/checks.js";
import { FIELDS } from "../settings/rules/fields.js";
import { GROUPS } from "../settings/rules/groups.js";
import { GUEST_USERS } from "../settings/rules/guest-users.js";
import { OBJECTS } from "../settings/rules/objects.js";
import { OTHER_ACCESS } from "../settings/rules/other-access.js";
import { OWD } from "../settings/rules/owd.js";
import type { Section } from "../settings/rules/section.js";
import { SESSION } from "../settings/rules/session.js";
import { SHARING } from "../settings/rules/sharing.js";
import { SYSTEM_PERMISSIONS } from "../settings/rules/system-permissions.js";

/** All rules. Each section has its own file in `settings`. */
export const RULES = {
  ...SYSTEM_PERMISSIONS.rules,
  ...OBJECTS.rules,
  ...FIELDS.rules,
  ...OTHER_ACCESS.rules,
  ...GUEST_USERS.rules,
  ...GROUPS.rules,
  ...SESSION.rules,
  ...OWD.rules,
  ...SHARING.rules,
  ...APEX.rules,
  ...CHECKS.rules,
} as const satisfies Section["rules"];

export type RuleId = keyof typeof RULES;

export const RULE_IDS = Object.keys(RULES) as RuleId[];
