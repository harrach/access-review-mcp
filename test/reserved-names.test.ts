import { describe, expect, it } from "vitest";
import { classify, notCheckedType } from "../src/metadata/classify.js";
import { reviewFiles } from "./helpers/review.js";
import { criteriaRule, customObject, el, path, permissionSet, sharingRules } from "./helpers/salesforce.js";

/** Every JavaScript object has properties with these names, so a careless lookup finds them. */
const RESERVED = ["constructor", "__proto__"];

describe("names that JavaScript itself uses", () => {
  it.each(RESERVED)("does not take a file with the ending %s for an access file", (name) => {
    for (const file of [name, `a/${name}`, `a/x.${name}`, `a/x.${name}-meta.xml`]) {
      expect(classify(file)).toBeUndefined();
      expect(notCheckedType(file)).toBeUndefined();
    }
  });

  it.each(RESERVED)("does not take the element <%s> for an access entry", async (name) => {
    const { findings } = await reviewFiles({}, { [path.permissionSet("A")]: permissionSet(el(name, "x")) });
    expect(findings).toEqual([]);
  });

  it.each(RESERVED)("cannot compare the default access %s", async (name) => {
    const { findings } = await reviewFiles(
      { [path.object("Case")]: customObject("Private") },
      { [path.object("Case")]: customObject(name) },
    );
    expect(findings).toMatchObject([{ rule: "OWD-03" }]);
  });

  it.each(RESERVED)("treats the unknown sharing level %s as wider", async (name) => {
    const rules = (level: string) => ({
      [path.sharing("Case")]: sharingRules(criteriaRule("R", level, el("role", "Office"))),
    });
    const { findings } = await reviewFiles(rules("Read"), rules(name));
    expect(findings).toMatchObject([{ rule: "SHR-03" }]);
  });
});
