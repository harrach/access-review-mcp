/**
 * Names of things in the results. The left side is the name in the code or in Salesforce: change
 * only the right side.
 */
export const NAMES = {
  /** In a finding, before the name of the component. */
  componentTypes: {
    PermissionSet: "Permission set",
    PermissionSetGroup: "Permission set group",
    Profile: "Profile",
    CustomObject: "Object",
    SharingRule: "Sharing rule",
    ApexClass: "Apex class",
    File: "File",
  },
  /** Before the name of what somebody gets access to. System permissions, objects and fields are clear without it. */
  accessKinds: {
    apexClass: "Apex class",
    page: "page",
    flow: "flow",
    customPermission: "custom permission",
    externalCredential: "external credential",
    externalDataSource: "external data source",
    agent: "agent",
    customSetting: "custom setting",
    customMetadataType: "custom metadata type",
    dataSpace: "data space",
  },
  /** What somebody can do, for example "Contact: read, edit". */
  rights: {
    read: "read",
    create: "create",
    edit: "edit",
    delete: "delete",
    "view all": "view all",
    "modify all": "modify all",
    "view all fields": "view all fields",
    use: "use",
    "read data through a parent": "read data through a parent",
    "read all data": "read all data",
    "see all objects": "see all objects",
  },
  /** When a name is empty after cleaning. */
  noName: "(no name)",
  /** The state of the project without a Git ref. */
  filesOnDisk: "files on disk",
} as const;

/** Files that also decide who sees what, but that this version does not read. */
export const NOT_CHECKED_TYPES = {
  /** By the ending of the file name, in lowercase. */
  byEnding: {
    sharingset: "Sharing set",
    useraccesspolicy: "User access policy",
    network: "Experience Cloud site",
    site: "Site",
    group: "Public group",
    role: "Role",
    queue: "Queue",
    delegategroup: "Delegated administration group",
    connectedapp: "Connected app",
    accountrelationshipsharerule: "Account relationship share rule",
    profilepasswordpolicy: "Profile password policy",
    profilesessionsetting: "Profile session setting",
  },
  /** The ending ".rule" is used for more types, so here the folder decides. */
  ruleByFolder: {
    restrictionrules: "Restriction rule",
    fieldrestrictionrules: "Field restriction rule",
  },
  bySettingsFile: {
    "sharing.settings": "Sharing settings",
    "security.settings": "Security settings",
  },
  deletionManifest: "Deletion manifest",
} as const;
