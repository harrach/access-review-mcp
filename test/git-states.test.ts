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

describe("Git states", () => {
  it("compares two branches without checking one of them out", async () => {
    const test = repo({ [SET]: plain });
    test.git("switch", "-q", "-c", "feature");
    test.commit({ [SET]: powerful });
    test.git("switch", "-q", "main");
    expect(await rules(test.root, "main", "feature")).toEqual(["SYS-01"]);
    expect(await rules(test.root, "main")).toEqual([]);
  });

  it("reviews changes on disk that are not committed, also new files", async () => {
    const test = repo({ [SET]: plain });
    test.write({ [path.permissionSet("New")]: powerful });
    expect(await rules(test.root)).toEqual(["SYS-01", "SYS-03"]);
  });

  it("accepts a file that is deleted on disk", async () => {
    const test = repo({ [SET]: plain, "README.md": "x" });
    test.remove(SET);
    expect(await rules(test.root)).toEqual([]);
  });

  it("does not review files that Git ignores", async () => {
    const test = repo({ ".gitignore": "old/\n" });
    test.write({ [`old/${SET}`]: powerful });
    expect(await rules(test.root)).toEqual([]);
  });

  it("starts at the commit where the branch split, so work on main is not mixed in", async () => {
    const test = repo({ [SET]: powerful });
    test.git("branch", "feature");
    test.commit({ [SET]: plain });
    expect(await rules(test.root, "main", "feature")).toEqual([]);
    expect(await rules(test.root, "main", "feature", true)).toEqual(["SYS-01"]);
  });
});
