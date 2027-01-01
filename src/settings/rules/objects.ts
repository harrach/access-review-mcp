import type { Section } from "./section.js";

export const OBJECTS = {
  rules: {
    "OBJ-01": {
      severity: "high",
      finds: "View All, Modify All or View All Fields on an object",
      reason: "This access ignores sharing rules or field permissions on the object.",
      fix: "Use normal read or edit access and open single records with sharing rules.",
    },
    "OBJ-02": {
      severity: "medium",
      finds: "Delete access on an object",
      reason: "Users can delete records of this object.",
      fix: "Check that these users must delete records. If not, set allowDelete to false.",
    },
    "OBJ-03": {
      severity: "info",
      finds: "Read, create or edit access on an object",
      reason: "This access is new.",
      fix: "Check that it is part of the planned change.",
    },
  },
  messages: {},
} as const satisfies Section;
