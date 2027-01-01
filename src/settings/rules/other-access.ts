import type { Section } from "./section.js";

export const OTHER_ACCESS = {
  rules: {
    "ACC-01": {
      severity: "low",
      finds: "Access to an Apex class, page, flow, custom permission, credential, agent or similar",
      reason: "This access is new.",
      fix: "Check that it is part of the planned change.",
    },
  },
  messages: {},
} as const satisfies Section;
