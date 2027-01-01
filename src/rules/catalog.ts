import { APEX } from "./settings/apex.js";
import { CHECKS } from "./settings/checks.js";
import { FIELDS } from "./settings/fields.js";
import { GROUPS } from "./settings/groups.js";
import { GUEST_USERS } from "./settings/guest-users.js";
import { OBJECTS } from "./settings/objects.js";
import { OTHER_ACCESS } from "./settings/other-access.js";
import { OWD } from "./settings/owd.js";
import type { Section } from "./settings/section.js";
import { SESSION } from "./settings/session.js";
import { SHARING } from "./settings/sharing.js";
import { SYSTEM_PERMISSIONS } from "./settings/system-permissions.js";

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
