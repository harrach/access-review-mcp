/** Why a file cannot be checked. The report shows these texts in the findings of CHK-01. */
export const FILE_PROBLEMS = {
  link: "The file is a symbolic link. Links are not followed.",
  tooLarge: "The file is larger than the size limit.",
  notInGit: "Git does not have the content of this file here.",
  nameNotUtf8: "The file name is not valid UTF-8.",
  outsideProject: "The file is outside the project folder.",
  notOpened: "The file could not be opened.",
  notNormalFile: "This is not a normal file.",

  textNotUtf8: "The file is not valid UTF-8 text.",
  otherEncoding: "The file declares an encoding other than UTF-8.",
  empty: "The file is empty.",
  otherType: "The file does not contain the metadata type that its name promises.",
  brokenXml: "The XML is broken.",
  doctype: "The file has a DOCTYPE. Salesforce files do not need one, so it was not read.",
  tooManyElements: "The XML has too many elements or levels.",

  notTrueOrFalse: "A value that must be true or false is something else.",
  entryWithoutSwitch: "An access entry does not say if it is on or off.",
  entryWithoutName: "An access entry has no name.",
  entryNameTooLong: "The name in an access entry is too long.",
  groupEntryWithoutName: "The group contains an entry without a name.",
  incompleteSharingRule: "A sharing rule has no name or no access level.",
  noApexClass: "No Apex class was found in the file.",
} as const;
