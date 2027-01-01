import { nameKey } from "../metadata/names.js";

/** From strongest to weakest. */
export const STRENGTHS = ["critical", "high", "normal"] as const;

export type Strength = (typeof STRENGTHS)[number];

/** Permissions that give control over the org, with what each one lets a user do. Names are from the Metadata API. */
const CRITICAL_PERMISSIONS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    ModifyAllData: "see, change and delete every record",
    ViewAllData: "see every record",
    ManageUsers: "create users and change what they can do",
    AuthorApex: "write code that can reach all data",
    ModifyMetadata: "change the setup of the org, including security",
    AssignPermissionSets: "give permission sets to users, also to themselves",
    ManageProfilesPermissionsets: "change profiles and permission sets, also their own",
  }).map(([name, meaning]) => [nameKey(name), meaning]),
);

const HIGH_PERMISSIONS: ReadonlySet<string> = new Set(
  [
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
  ].map(nameKey),
);

export function strengthOf(permission: string): Strength {
  const key = nameKey(permission);
  if (CRITICAL_PERMISSIONS.has(key)) return "critical";
  return HIGH_PERMISSIONS.has(key) ? "high" : "normal";
}

/** What a critical permission lets a user do, for example "see every record". */
export function meaningOf(permission: string): string | undefined {
  return CRITICAL_PERMISSIONS.get(nameKey(permission));
}
