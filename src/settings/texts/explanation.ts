/** The notes in the answer of explain_access. */
export const EXPLANATION = {
  mutingPermissionSet:
    "This is a muting permission set. The access in this list is taken away from the groups that use it.",
  profile:
    "A retrieved profile can be incomplete. It contains only entries for the components that were retrieved with it.",
  missingSet: "Permission set {set} is in the group but not in the project, so its access is missing here.",
  missingMutingSet: "Muting permission set {mutingSet} is not in the project, so its effect is missing here.",
  projectSettingsBroken: "The settings file is not valid. The default settings were used.",
  unreadFile: "{file} could not be read, so this answer is not complete. {problem}",
  unreadClassification: "{file} could not be read, so its data classification is not known.",
  modifyAllData:
    "ModifyAllData gives full access to the records of all objects, also of objects that are not in this list.",
  viewAllData:
    "ViewAllData gives read access to the records of all objects, also of objects that are not in this list.",
} as const;
