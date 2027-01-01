import { describe, expect, it } from "vitest";
import { RULE_IDS, RULES, type RuleId } from "../src/rules/catalog.js";
import { matchesPattern } from "../src/rules/sensitive.js";
import type { Files } from "./helpers/memory.js";
import { reviewFiles } from "./helpers/review.js";
import {
  classAccess,
  classMeta,
  criteriaRule,
  criterion,
  customField,
  customObject,
  el,
  fieldPermission,
  flowAccess,
  GUEST,
  group,
  guestRule,
  INTERNAL,
  mutingSet,
  objectPermission,
  path,
  permissionSet,
  profile,
  sharingRules,
  userPermission,
} from "./helpers/salesforce.js";

interface Case {
  name: string;
  base: Files;
  head: Files;
}

interface FoundCase extends Case {
  /** Parts of the finding that must be exactly like this. */
  expect: { file: string; line: number | null; name: string; access: string[]; alsoThrough?: string[] };
}

const SET = path.permissionSet("Volunteer");
const EMPTY_SET = { [SET]: permissionSet() };
const withSet = (...children: string[]): Files => ({ [SET]: permissionSet(...children) });

const GUEST_PROFILE = path.profile("Website");
const guest = (...children: string[]): Files => ({ [GUEST_PROFILE]: profile(GUEST, ...children) });

const DONATION = path.object("Donation__c");
const DONATION_RULES = path.sharing("Donation__c");
const CLASS = path.apex("DonationService");
const CLASS_META = path.apexMeta("DonationService");
const apex = (source: string, version = "66.0"): Files => ({
  [CLASS]: source,
  [CLASS_META]: classMeta(version),
});

const toRole = el("role", "Finance");
const toAll = el("allInternalUsers");

/** Every rule has at least one change that it must find, and one similar change that it must not find. */
const CASES: Record<RuleId, { found: FoundCase[]; notFound: Case[] }> = {
  "SYS-01": {
    found: [
      {
        name: "Modify All Data in a permission set",
        base: EMPTY_SET,
        head: withSet(userPermission("ModifyAllData")),
        expect: { file: SET, line: 3, name: "Volunteer", access: ["ModifyAllData"] },
      },
      {
        name: "Author Apex in a profile",
        base: { [path.profile("Staff")]: profile(INTERNAL) },
        head: { [path.profile("Staff")]: profile(INTERNAL, userPermission("AuthorApex")) },
        expect: { file: path.profile("Staff"), line: 3, name: "Staff", access: ["AuthorApex"] },
      },
    ],
    notFound: [
      {
        name: "the permission is switched off",
        base: EMPTY_SET,
        head: withSet(userPermission("ModifyAllData", false)),
      },
      {
        name: "the permission was there before",
        base: withSet(userPermission("ModifyAllData")),
        head: withSet(userPermission("ModifyAllData"), userPermission("RunReports")),
      },
      {
        name: "View All Data after Modify All Data gives nothing new",
        base: withSet(userPermission("ModifyAllData")),
        head: withSet(userPermission("ViewAllData")),
      },
    ],
  },
  "SYS-02": {
    found: [
      {
        name: "Customize Application",
        base: EMPTY_SET,
        head: withSet(userPermission("CustomizeApplication")),
        expect: { file: SET, line: 3, name: "Volunteer", access: ["CustomizeApplication"] },
      },
    ],
    notFound: [{ name: "a normal permission", base: EMPTY_SET, head: withSet(userPermission("RunReports")) }],
  },
  "SYS-03": {
    found: [
      {
        name: "two normal permissions are one finding",
        base: EMPTY_SET,
        head: withSet(userPermission("RunReports"), userPermission("ApiEnabled")),
        expect: { file: SET, line: 3, name: "Volunteer", access: ["ApiEnabled", "RunReports"] },
      },
    ],
    notFound: [
      {
        name: "the permission is removed",
        base: withSet(userPermission("RunReports")),
        head: EMPTY_SET,
      },
    ],
  },
  "OBJ-01": {
    found: [
      {
        name: "Modify All and View All on an object",
        base: withSet(objectPermission("Donation__c", "r")),
        head: withSet(objectPermission("Donation__c", "rcedVM")),
        expect: { file: SET, line: 8, name: "Volunteer", access: ["Donation__c: view all, modify all"] },
      },
      {
        name: "View All Fields",
        base: withSet(objectPermission("Donation__c", "r")),
        head: withSet(objectPermission("Donation__c", "rF")),
        expect: { file: SET, line: 10, name: "Volunteer", access: ["Donation__c: view all fields"] },
      },
    ],
    notFound: [
      {
        name: "normal edit access",
        base: withSet(objectPermission("Donation__c", "r")),
        head: withSet(objectPermission("Donation__c", "rce")),
      },
      {
        name: "Modify All is replaced by View All",
        base: withSet(objectPermission("Donation__c", "rcedVM")),
        head: withSet(objectPermission("Donation__c", "rcedV")),
      },
    ],
  },
  "OBJ-02": {
    found: [
      {
        name: "delete",
        base: withSet(objectPermission("Donation__c", "re")),
        head: withSet(objectPermission("Donation__c", "red")),
        expect: { file: SET, line: 5, name: "Volunteer", access: ["Donation__c: delete"] },
      },
    ],
    notFound: [
      {
        name: "delete was part of Modify All",
        base: withSet(objectPermission("Donation__c", "rcedVM")),
        head: withSet(objectPermission("Donation__c", "rced")),
      },
    ],
  },
  "OBJ-03": {
    found: [
      {
        name: "read and create on two objects are one finding",
        base: EMPTY_SET,
        head: withSet(objectPermission("Shift__c", "rc"), objectPermission("Donation__c", "r")),
        expect: {
          file: SET,
          line: 4,
          name: "Volunteer",
          access: ["Donation__c: read", "Shift__c: read, create"],
        },
      },
    ],
    notFound: [
      {
        name: "only the spelling of the object name is different",
        base: withSet(objectPermission("donation__c", "r")),
        head: withSet(objectPermission("Donation__c", "r")),
      },
    ],
  },
  "FLD-01": {
    found: [
      {
        name: "built-in name: birthdate",
        base: EMPTY_SET,
        head: withSet(fieldPermission("Contact.Birthdate", "read")),
        expect: { file: SET, line: 6, name: "Volunteer", access: ["Contact.Birthdate: read"] },
      },
      {
        name: "the field has a classification",
        base: {
          ...EMPTY_SET,
          [path.field("Contact", "Notes__c")]: customField("Notes__c", el("complianceGroup", "GDPR")),
        },
        head: {
          ...withSet(fieldPermission("Contact.Notes__c", "edit")),
          [path.field("Contact", "Notes__c")]: customField("Notes__c", el("complianceGroup", "GDPR")),
        },
        expect: { file: SET, line: 4, name: "Volunteer", access: ["Contact.Notes__c: read, edit"] },
      },
      {
        name: "the classification is removed in the same change",
        base: {
          ...EMPTY_SET,
          [path.field("Contact", "Notes__c")]: customField(
            "Notes__c",
            el("securityClassification", "Restricted"),
          ),
        },
        head: {
          ...withSet(fieldPermission("Contact.Notes__c", "read")),
          [path.field("Contact", "Notes__c")]: customField("Notes__c"),
        },
        expect: { file: SET, line: 6, name: "Volunteer", access: ["Contact.Notes__c: read"] },
      },
      {
        name: "the project lists the field",
        base: { ...EMPTY_SET, ".access-review.json": '{"sensitiveFields":["Contact.Family_*"]}' },
        head: {
          ...withSet(fieldPermission("Contact.Family_Notes__c", "read")),
          ".access-review.json": '{"sensitiveFields":["Contact.Family_*"]}',
        },
        expect: { file: SET, line: 6, name: "Volunteer", access: ["Contact.Family_Notes__c: read"] },
      },
    ],
    notFound: [
      {
        name: "a name that only contains the letters",
        base: EMPTY_SET,
        head: withSet(fieldPermission("Account.BusinessName__c", "read")),
      },
      {
        name: "the project says that the field is not sensitive",
        base: { ...EMPTY_SET, ".access-review.json": '{"notSensitiveFields":["*.Health_Score__c"]}' },
        head: {
          ...withSet(fieldPermission("Account.Health_Score__c", "read")),
          ".access-review.json": '{"notSensitiveFields":["*.Health_Score__c"]}',
        },
      },
      {
        name: "a public classification",
        base: {
          ...EMPTY_SET,
          [path.field("Contact", "City__c")]: customField("City__c", el("securityClassification", "Public")),
        },
        head: {
          ...withSet(fieldPermission("Contact.City__c", "read")),
          [path.field("Contact", "City__c")]: customField("City__c", el("securityClassification", "Public")),
        },
      },
      {
        name: "View All Fields is replaced by single fields",
        base: withSet(objectPermission("Contact", "rF")),
        head: withSet(objectPermission("Contact", "r"), fieldPermission("Contact.Birthdate", "read")),
      },
    ],
  },
  "FLD-02": {
    found: [
      {
        name: "fields of a new permission set",
        base: {},
        head: withSet(
          fieldPermission("Donation__c.Amount__c", "edit"),
          fieldPermission("Donation__c.Date__c", "read"),
        ),
        expect: {
          file: SET,
          line: 4,
          name: "Volunteer",
          access: ["Donation__c.Amount__c: read, edit", "Donation__c.Date__c: read"],
        },
      },
    ],
    notFound: [
      {
        name: "the field has no access",
        base: EMPTY_SET,
        head: withSet(fieldPermission("Donation__c.Amount__c", "none")),
      },
      {
        name: "edit becomes read",
        base: withSet(fieldPermission("Donation__c.Amount__c", "edit")),
        head: withSet(fieldPermission("Donation__c.Amount__c", "read")),
      },
    ],
  },
  "ACC-01": {
    found: [
      {
        name: "class, flow, credential and agent",
        base: EMPTY_SET,
        head: withSet(
          classAccess("DonationService"),
          flowAccess("Thank_Donor"),
          el(
            "externalCredentialPrincipalAccesses",
            el("enabled", "true"),
            el("externalCredentialPrincipal", "Bank-Main"),
          ),
          el("agentAccesses", el("agentName", "Helper"), el("enabled", "true")),
        ),
        expect: {
          file: SET,
          line: 3,
          name: "Volunteer",
          access: [
            "Apex class DonationService",
            "agent Helper",
            "external credential Bank-Main",
            "flow Thank_Donor",
          ],
        },
      },
      {
        name: "a kind of access that this version does not know",
        base: EMPTY_SET,
        head: withSet(el("robotAccesses", el("enabled", "true"), el("robot", "R2"))),
        expect: { file: SET, line: 3, name: "Volunteer", access: ["robotAccesses R2"] },
      },
    ],
    notFound: [
      { name: "the class is off", base: EMPTY_SET, head: withSet(classAccess("DonationService", false)) },
    ],
  },
  "GST-01": {
    found: [
      {
        name: "guests can create records",
        base: guest(objectPermission("Donation__c", "r")),
        head: guest(objectPermission("Donation__c", "rc")),
        expect: { file: GUEST_PROFILE, line: 4, name: "Website", access: ["Donation__c: create"] },
      },
      {
        name: "guests can read a sensitive field",
        base: guest(),
        head: guest(fieldPermission("Contact.Birthdate", "read")),
        expect: { file: GUEST_PROFILE, line: 6, name: "Website", access: ["Contact.Birthdate: read"] },
      },
    ],
    notFound: [
      {
        name: "the profile is not for guests",
        base: { [GUEST_PROFILE]: profile(INTERNAL) },
        head: { [GUEST_PROFILE]: profile(INTERNAL, objectPermission("Donation__c", "rc")) },
      },
    ],
  },
  "GST-02": {
    found: [
      {
        name: "guests can read an object",
        base: guest(),
        head: guest(objectPermission("Event__c", "r")),
        expect: { file: GUEST_PROFILE, line: 7, name: "Website", access: ["Event__c: read"] },
      },
      {
        name: "guests can run a class",
        base: guest(),
        head: guest(classAccess("SignUpController")),
        expect: { file: GUEST_PROFILE, line: 3, name: "Website", access: ["Apex class SignUpController"] },
      },
    ],
    notFound: [
      {
        name: "a guest loses access",
        base: guest(objectPermission("Event__c", "r")),
        head: guest(objectPermission("Event__c", "")),
      },
    ],
  },
  "GST-03": {
    found: [
      {
        name: "guests can read a normal field",
        base: guest(),
        head: guest(fieldPermission("Event__c.City__c", "read")),
        expect: { file: GUEST_PROFILE, line: 6, name: "Website", access: ["Event__c.City__c: read"] },
      },
    ],
    notFound: [
      {
        name: "the same field in an internal profile",
        base: { [GUEST_PROFILE]: profile(INTERNAL) },
        head: { [GUEST_PROFILE]: profile(INTERNAL, fieldPermission("Event__c.City__c", "read")) },
      },
    ],
  },
  "MUT-01": {
    found: [
      {
        name: "the only group with the set mutes the new access",
        base: {
          ...EMPTY_SET,
          [path.group("Team")]: group(["Volunteer"], ["Team_Muting"]),
          [path.muting("Team_Muting")]: mutingSet(objectPermission("Donation__c", "d")),
        },
        head: {
          ...withSet(objectPermission("Donation__c", "d")),
          [path.group("Team")]: group(["Volunteer"], ["Team_Muting"]),
          [path.muting("Team_Muting")]: mutingSet(objectPermission("Donation__c", "d")),
        },
        expect: { file: SET, line: 5, name: "Volunteer", access: ["Donation__c: delete"] },
      },
    ],
    notFound: [
      {
        name: "a second group does not mute it",
        base: {
          ...EMPTY_SET,
          [path.group("Team")]: group(["Volunteer"], ["Team_Muting"]),
          [path.group("Office")]: group(["Volunteer"]),
          [path.muting("Team_Muting")]: mutingSet(objectPermission("Donation__c", "d")),
        },
        head: {
          ...withSet(objectPermission("Donation__c", "d")),
          [path.group("Team")]: group(["Volunteer"], ["Team_Muting"]),
          [path.group("Office")]: group(["Volunteer"]),
          [path.muting("Team_Muting")]: mutingSet(objectPermission("Donation__c", "d")),
        },
      },
    ],
  },
  "SES-01": {
    found: [
      {
        name: "activation is switched off",
        base: withSet(el("hasActivationRequired", "true"), userPermission("RunReports")),
        head: withSet(el("hasActivationRequired", "false"), userPermission("RunReports")),
        expect: { file: SET, line: 3, name: "Volunteer", access: ["all its access, without activation"] },
      },
    ],
    notFound: [
      {
        name: "activation is switched on",
        base: withSet(el("hasActivationRequired", "false"), userPermission("RunReports")),
        head: withSet(el("hasActivationRequired", "true"), userPermission("RunReports")),
      },
    ],
  },
  "OWD-01": {
    found: [
      {
        name: "external users can read all records",
        base: { [DONATION]: customObject("Private", "Private") },
        head: { [DONATION]: customObject("Private", "Read") },
        expect: {
          file: DONATION,
          line: 3,
          name: "Donation__c",
          access: ["default access for external users (sites and portals): Read"],
        },
      },
    ],
    notFound: [
      {
        name: "external access is closed",
        base: { [DONATION]: customObject("Read", "Read") },
        head: { [DONATION]: customObject("Read", "Private") },
      },
    ],
  },
  "OWD-02": {
    found: [
      {
        name: "internal users can edit all records",
        base: { [DONATION]: customObject("Read", "Private") },
        head: { [DONATION]: customObject("ReadWrite", "Private") },
        expect: {
          file: DONATION,
          line: 5,
          name: "Donation__c",
          access: ["default access for internal users: ReadWrite"],
        },
      },
    ],
    notFound: [
      {
        name: "internal access is closed",
        base: { [DONATION]: customObject("ReadWrite") },
        head: { [DONATION]: customObject("Private") },
      },
    ],
  },
  "OWD-03": {
    found: [
      {
        name: "a new public object",
        base: {},
        head: { [DONATION]: customObject("ReadWrite") },
        expect: {
          file: DONATION,
          line: 4,
          name: "Donation__c",
          access: ["default access for internal users: ReadWrite"],
        },
      },
      {
        name: "from the parent object to public",
        base: { [DONATION]: customObject("ControlledByParent") },
        head: { [DONATION]: customObject("ReadWrite") },
        expect: {
          file: DONATION,
          line: 4,
          name: "Donation__c",
          access: ["default access for internal users: ReadWrite"],
        },
      },
      {
        name: "a value that this version does not know",
        base: { [DONATION]: customObject("Private") },
        head: { [DONATION]: customObject("SomethingNew") },
        expect: {
          file: DONATION,
          line: 4,
          name: "Donation__c",
          access: ["default access for internal users: SomethingNew"],
        },
      },
    ],
    notFound: [
      { name: "a new private object", base: {}, head: { [DONATION]: customObject("Private", "Private") } },
      { name: "a new detail object", base: {}, head: { [DONATION]: customObject("ControlledByParent") } },
    ],
  },
  "SHR-01": {
    found: [
      {
        name: "a new guest rule",
        base: {},
        head: { [DONATION_RULES]: sharingRules(guestRule("Public", criterion("Public__c", "True"))) },
        expect: {
          file: DONATION_RULES,
          line: 3,
          name: "Donation__c.Public",
          access: ["Donation__c: Read for guestUser Website"],
        },
      },
      {
        name: "a guest rule loses a condition",
        base: {
          [DONATION_RULES]: sharingRules(
            guestRule("Public", criterion("Public__c", "True"), criterion("Old__c", "False")),
          ),
        },
        head: { [DONATION_RULES]: sharingRules(guestRule("Public", criterion("Public__c", "True"))) },
        expect: {
          file: DONATION_RULES,
          line: 3,
          name: "Donation__c.Public",
          access: ["Donation__c: Read for guestUser Website"],
        },
      },
    ],
    notFound: [
      {
        name: "a guest rule gets one more condition",
        base: { [DONATION_RULES]: sharingRules(guestRule("Public", criterion("Public__c", "True"))) },
        head: {
          [DONATION_RULES]: sharingRules(
            guestRule("Public", criterion("Public__c", "True"), criterion("Old__c", "False")),
          ),
        },
      },
    ],
  },
  "SHR-02": {
    found: [
      {
        name: "a team rule is now for everybody",
        base: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Read", toRole)) },
        head: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Read", toAll)) },
        expect: {
          file: DONATION_RULES,
          line: 3,
          name: "Donation__c.Big",
          access: ["Donation__c: Read for allInternalUsers"],
        },
      },
    ],
    notFound: [
      {
        name: "a rule for one role",
        base: {},
        head: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Read", toRole)) },
      },
    ],
  },
  "SHR-03": {
    found: [
      {
        name: "read becomes edit",
        base: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Read", toRole)) },
        head: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Edit", toRole)) },
        expect: {
          file: DONATION_RULES,
          line: 5,
          name: "Donation__c.Big",
          access: ["Donation__c: Edit for role Finance"],
        },
      },
      {
        name: "an account rule also opens cases",
        base: {
          [path.sharing("Account")]: sharingRules(
            criteriaRule("Partners", "Read", toRole, el("accountSettings", el("caseAccessLevel", "None"))),
          ),
        },
        head: {
          [path.sharing("Account")]: sharingRules(
            criteriaRule("Partners", "Read", toRole, el("accountSettings", el("caseAccessLevel", "Edit"))),
          ),
        },
        expect: {
          file: path.sharing("Account"),
          line: 11,
          name: "Account.Partners",
          access: ["Account: Read for role Finance", "Case of the account: Edit"],
        },
      },
      {
        name: "the rule now covers records of site users",
        base: {
          [DONATION_RULES]: sharingRules(
            criteriaRule("Big", "Read", toRole, el("includeRecordsOwnedByAll", "false")),
          ),
        },
        head: {
          [DONATION_RULES]: sharingRules(
            criteriaRule("Big", "Read", toRole, el("includeRecordsOwnedByAll", "true")),
          ),
        },
        expect: {
          file: DONATION_RULES,
          line: 10,
          name: "Donation__c.Big",
          access: ["Donation__c: Read for role Finance"],
        },
      },
    ],
    notFound: [
      {
        name: "edit becomes read",
        base: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Edit", toRole)) },
        head: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Read", toRole)) },
      },
      {
        name: "only the name of the rule changes",
        base: { [DONATION_RULES]: sharingRules(criteriaRule("Big", "Edit", toRole)) },
        head: { [DONATION_RULES]: sharingRules(criteriaRule("Large", "Edit", toRole)) },
      },
    ],
  },
  "APX-01": {
    found: [
      {
        name: "with sharing becomes without sharing",
        base: apex("public with sharing class DonationService {\n}\n"),
        head: apex("public without sharing class DonationService {\n}\n"),
        expect: {
          file: CLASS,
          line: 1,
          name: "DonationService",
          access: ["all records, without sharing rules"],
        },
      },
      {
        name: "a new inner class without sharing",
        base: apex("public with sharing class DonationService {\n}\n"),
        head: apex(
          "public with sharing class DonationService {\n  private without sharing class Everything {\n  }\n}\n",
        ),
        expect: {
          file: CLASS,
          line: 2,
          name: "DonationService.Everything",
          access: ["all records, without sharing rules"],
        },
      },
    ],
    notFound: [
      {
        name: "the words are only in a comment and a string",
        base: apex("public with sharing class DonationService {\n}\n"),
        head: apex(
          "// without sharing class A\npublic with sharing class DonationService {\n  String s = 'without sharing class B {';\n}\n",
        ),
      },
      {
        name: "a test class",
        base: {},
        head: apex("@IsTest\nprivate without sharing class DonationService {\n}\n"),
      },
    ],
  },
  "APX-02": {
    found: [
      {
        name: "a new class without a declaration",
        base: {},
        head: apex("public class DonationService {\n}\n"),
        expect: { file: CLASS, line: 1, name: "DonationService", access: ["possibly all records"] },
      },
      {
        name: "the API version goes down",
        base: apex("public class DonationService {\n}\n", "67.0"),
        head: apex("public class DonationService {\n}\n", "66.0"),
        expect: { file: CLASS, line: 1, name: "DonationService", access: ["possibly all records"] },
      },
    ],
    notFound: [
      {
        name: "inherited sharing",
        base: {},
        head: apex("public inherited sharing class DonationService {\n}\n"),
      },
      {
        name: "the class had no declaration before",
        base: apex("public class DonationService {\n}\n"),
        head: apex("public class DonationService {\n  Integer total = 0;\n}\n"),
      },
      { name: "an interface", base: {}, head: apex("public interface DonationService {\n}\n") },
      {
        name: "a new inner class without a declaration",
        base: apex("public with sharing class DonationService {\n}\n"),
        head: apex("public with sharing class DonationService {\n  class Line {}\n}\n"),
      },
    ],
  },
  "APX-03": {
    found: [
      {
        name: "a new class in a version with a safe default",
        base: {},
        head: apex("public class DonationService {\n}\n", "67.0"),
        expect: {
          file: CLASS,
          line: 1,
          name: "DonationService",
          access: ["records of the user, by default"],
        },
      },
    ],
    notFound: [
      {
        name: "with sharing",
        base: {},
        head: apex("public with sharing class DonationService {\n}\n", "67.0"),
      },
    ],
  },
  "CHK-01": {
    found: [
      {
        name: "broken XML",
        base: EMPTY_SET,
        head: { [SET]: "<PermissionSet>\n<label>Test</PermissionSet>" },
        expect: { file: SET, line: 2, name: "Volunteer.permissionset-meta.xml", access: ["unknown"] },
      },
      {
        name: "a value that is not true or false",
        base: EMPTY_SET,
        head: {
          [SET]: permissionSet(el("userPermissions", el("enabled", "maybe"), el("name", "ModifyAllData"))),
        },
        expect: { file: SET, line: 4, name: "Volunteer.permissionset-meta.xml", access: ["unknown"] },
      },
    ],
    notFound: [{ name: "a file that is only gone", base: EMPTY_SET, head: {} }],
  },
  "CHK-02": {
    found: [
      {
        name: "the group includes a set that is not in the project",
        base: { ...EMPTY_SET, [path.group("Team")]: group(["Volunteer"]) },
        head: { ...EMPTY_SET, [path.group("Team")]: group(["Volunteer", "vendor__Admin"]) },
        expect: { file: path.group("Team"), line: 5, name: "Team", access: ["everything in vendor__Admin"] },
      },
    ],
    notFound: [
      {
        name: "the unknown set was in the group before",
        base: { [path.group("Team")]: group(["vendor__Admin"]) },
        head: { [path.group("Team")]: group(["vendor__Admin"], [], el("description", "New text")) },
      },
    ],
  },
};

describe.each(RULE_IDS)("%s", (rule) => {
  const { found, notFound } = CASES[rule];

  it.each(found)("finds: $name", async ({ base, head, expect: expected }) => {
    const { findings } = await reviewFiles(base, head);
    const matches = findings.filter((entry) => entry.rule === rule);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      severity: RULES[rule].severity,
      file: expected.file,
      line: expected.line,
      grantedBy: { name: expected.name },
      access: expected.access,
      alsoThrough: expected.alsoThrough ?? [],
      fix: RULES[rule].fix,
    });
    // Not empty, and every placeholder has its value.
    expect(matches[0]?.reason).not.toMatch(/^\s*$|\{\w+\}/);
  });

  it.each(notFound)("does not find: $name", async ({ base, head }) => {
    const { findings } = await reviewFiles(base, head);
    expect(findings.filter((entry) => entry.rule === rule)).toEqual([]);
  });

  it("has both kinds of tests", () => {
    expect(found.length).toBeGreaterThan(0);
    expect(notFound.length).toBeGreaterThan(0);
  });
});

describe("details", () => {
  it.each([
    ["Contact.*", "contact.Any__c", true],
    ["*.Bank_*", "Account.Bank_Name__c", true],
    ["*.Bank_*", "Account.My_Bank_Name__c", false],
    ["*.*Bank*__c", "Account.My_Bank_Name__c", true],
    ["Contact.Name", "Contact.Name", true],
    ["Contact.Name", "Contact.Name2", false],
    ["a*a.x", "a.x", false],
  ])("the pattern %s and the field %s", (pattern, field, expected) => {
    expect(matchesPattern(pattern, field)).toBe(expected);
  });

  it("keeps long field names and all rights complete", async () => {
    const field = `Kitchen__Volunteer_Shift_Assignment_Preference_Detail__c.Kitchen__Preferred_Contact_Person_During_The_Shift__c`;
    const { findings } = await reviewFiles(
      {},
      {
        [path.permissionSet("Long")]: permissionSet(fieldPermission(field, "edit")),
      },
    );
    expect(findings[0]?.access).toEqual([`${field}: read, edit`]);
  });

  it("still finds new access when another part of a split permission set is broken", async () => {
    const part = (name: string) => `force-app/main/default/permissionsets/Split/${name}-meta.xml`;
    const main = part("Split.permissionset");
    const users = part("Split.userPermissions");
    const classes = part("Split.classAccesses");
    const root = (...content: string[]) => permissionSet(...content);
    const before = {
      [main]: root(el("hasActivationRequired", "true")),
      [users]: root(userPermission("RunReports")),
      [classes]: root(classAccess("A")),
    };
    const { findings } = await reviewFiles(before, {
      [main]: "<PermissionSet>",
      [users]: root(userPermission("RunReports"), userPermission("ModifyAllData")),
      [classes]: root(classAccess("A")),
    });
    expect(findings.map(({ rule }) => rule)).toEqual(["SYS-01", "CHK-01"]);
  });

  it("treats a guest permission set that joins a group as guest access", async () => {
    const set = permissionSet(el("license", "Guest User License"), objectPermission("Event__c", "r"));
    const files = { [path.permissionSet("Visitor")]: set };
    const { findings } = await reviewFiles(files, { ...files, [path.group("Team")]: group(["Visitor"]) });
    expect(findings.map(({ rule }) => rule)).toEqual(["GST-02"]);
  });
});
