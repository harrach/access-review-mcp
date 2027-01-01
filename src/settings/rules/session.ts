import type { Section } from "./section.js";

export const SESSION = {
  rules: {
    "SES-01": {
      severity: "medium",
      finds: "A permission set or group that is now active without activation in the session",
      reason: "Before, users had to activate this access in their session. Now it is always active.",
      fix: "Set hasActivationRequired to true again, or confirm that the access may always be active.",
    },
  },
  messages: {
    access: "all its access, without activation",
  },
} as const satisfies Section;
