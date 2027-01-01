import { afterEach, describe, expect, it } from "vitest";
import { Project } from "../src/project.js";
import { review } from "../src/review/review.js";
import { TestRepo } from "./helpers/repo.js";
import { path, permissionSet, userPermission } from "./helpers/salesforce.js";

const SET = path.permissionSet("Volunteer");
const plain = permissionSet(userPermission("RunReports"));
const powerful = permissionSet(userPermission("RunReports"), userPermission("ModifyAllData"));

const repos: TestRepo[] = [];
function repo(files = {}): TestRepo {
  const created = new TestRepo(files);
  repos.push(created);
  return created;
}
afterEach(() => {
  for (const created of repos.splice(0)) created.delete();
});

async function rules(root: string, base?: string, head?: string, exactBase?: boolean) {
  const project = await Project.open(root);
  const { before, after } = await project.compare(base, head, exactBase);
  return (await review(before, after)).findings.map(({ rule }) => rule);
}

describe("files in a Git project", () => {
  it("reads a project in a folder of a larger repository, and nothing outside of it", async () => {
    const test = repo({ [`sales/${SET}`]: plain, [`other/${SET}`]: plain });
    test.commit({ [`sales/${SET}`]: powerful, [`other/${path.permissionSet("Else")}`]: powerful });
    const project = await Project.open(`${test.root}/sales`);
    const { before, after } = await project.compare("HEAD~1", "HEAD");
    expect([...after.entries.keys()]).toEqual([SET]);
    expect((await review(before, after)).findings.map(({ file }) => file)).toEqual([SET]);
    expect(await rules(`${test.root}/sales`, "HEAD~1")).toEqual(["SYS-01"]);
  });

  it("is not confused by Windows line ends on disk", async () => {
    const test = repo({ [SET]: powerful });
    test.write({ [SET]: powerful.replaceAll("\n", "\r\n") });
    const project = await Project.open(test.root);
    const { before, after } = await project.compare();
    expect(await review(before, after)).toMatchObject({ changedFiles: 0, findings: [] });
  });

  it("compares a file of more than 1 MB with its old version", async () => {
    const filler = Array.from({ length: 12_000 }, (_, index) => userPermission(`Custom_${index}`));
    const base = permissionSet(...filler, userPermission("ViewAllData"));
    expect(base.length).toBeGreaterThan(1_000_000);
    const test = repo({ [SET]: base });
    test.commit({
      [SET]: permissionSet(...filler, userPermission("ViewAllData"), userPermission("DataExport")),
    });
    expect(await rules(test.root, "HEAD~1", "HEAD")).toEqual(["SYS-02"]);
  });

  it("uses the settings from before the change", async () => {
    const field = path.permissionSet("Fields");
    const access = permissionSet(
      "<fieldPermissions>\n<editable>false</editable>\n<field>Contact.Passport__c</field>\n<readable>true</readable>\n</fieldPermissions>",
    );
    const test = repo({ [SET]: plain });
    test.write({ [field]: access, ".access-review.json": '{"notSensitiveFields":["*.*"]}' });
    const project = await Project.open(test.root);
    const { before, after } = await project.compare();
    const result = await review(before, after);
    expect(result.findings.map(({ rule }) => rule)).toEqual(["FLD-01"]);
    expect(result.notes.join()).toContain("also edits `.access-review.json`");
  });

  it("says when there is nothing to compare", async () => {
    const test = repo({ [SET]: powerful });
    const project = await Project.open(test.root);
    const { before, after } = await project.compare();
    expect((await review(before, after)).notes.join()).toContain("Check that you compared the right ones");
  });

  it("lists changed files that it does not check", async () => {
    const test = repo({ [SET]: plain });
    test.write({
      "force-app/main/default/restrictionRules/Own.rule-meta.xml": "<RestrictionRule/>",
      "force-app/main/default/moderation/Site.words.rule-meta.xml": "<KeywordList/>",
      "manifest/destructiveChanges.xml": "<Package/>",
    });
    const project = await Project.open(test.root);
    const { before, after } = await project.compare();
    expect((await review(before, after)).notChecked).toEqual([
      { type: "Deletion manifest", file: "manifest/destructiveChanges.xml" },
      { type: "Restriction rule", file: "force-app/main/default/restrictionRules/Own.rule-meta.xml" },
    ]);
  });
});
