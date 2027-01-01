import type { Section } from "./section.js";

export const SYSTEM_PERMISSIONS = {
  rules: {
    "SYS-01": {
      severity: "critical",
      finds: "A system permission that gives control over all data, users, code or permissions",
      reason: "With this permission, a user can {meaning}.",
      fix: "Remove it. Give access to the single objects or tasks that people need instead.",
    },
    "SYS-02": {
      severity: "high",
      finds: "Another strong system permission, such as Customize Application or Weekly Data Export",
      reason: "This is a strong permission for the whole org, not only for some records.",
      fix: "Check that every user of this permission set or profile needs it. If not, remove it.",
    },
    "SYS-03": {
      severity: "low",
      finds: "Any other new system permission",
      reason: "This access is new.",
      fix: "Check that it is part of the planned change.",
    },
  },
  messages: {
    /** Comes after the reason of the rule. */
    includedObjects:
      "It also includes new access to single objects in the same change. Number of objects: {count}. If you remove this permission, also remove that access.",
  },
} as const satisfies Section;

/**
 * Permissions that give control over the org (SYS-01), with what each one lets a user do.
 * Names are from the Metadata API.
 */
export const CRITICAL_PERMISSIONS = {
  ModifyAllData: "see, change and delete every record",
  ViewAllData: "see every record",
  ManageUsers: "create users and change what they can do",
  AuthorApex: "write code that can reach all data",
  ModifyMetadata: "change the setup of the org, including security",
  AssignPermissionSets: "give permission sets to users, also to themselves",
  ManageProfilesPermissionsets: "change profiles and permission sets, also their own",
} as const;

/** Other strong permissions (SYS-02). */
export const HIGH_PERMISSIONS = [
  "ActivateSystemModeFlows",
  "BreakGlassLoginAllowed",
  "BulkApiHardDelete",
  "CanApproveUninstalledApps",
  "CanDoActAsUser",
  "CustomizeApplication",
  "DataExport",
  "DelegatedTwoFactor",
  "FreezeUsers",
  "InstallPackaging",
  "ManageAuthProviders",
  "ManageCertificates",
  "ManageEncryptionKeys",
  "ManageInternalUsers",
  "ManageIpAddresses",
  "ManageLoginAccessPolicies",
  "ManageNamedCredentials",
  "ManageNetworks",
  "ManagePasswordPolicies",
  "ManageRemoteAccess",
  "ManageRoles",
  "ManageSandboxes",
  "ManageSessionPermissionSets",
  "ManageSharing",
  "ManageTwoFactor",
  "PasswordNeverExpires",
  "PrivacyDataAccess",
  "QueryAllFiles",
  "ResetPasswords",
  "SCEViewAllData",
  "TransferAnyEntity",
  "ViewAllCustomSettings",
  "ViewAllFieldsGlobal",
  "ViewAllUsers",
  "ViewEncryptedData",
] as const;
