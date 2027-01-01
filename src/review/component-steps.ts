import { loadApex } from "../load/apex.js";
import { loadObjects } from "../load/objects.js";
import type { Loaded } from "../load/read-files.js";
import { loadSharingRules } from "../load/sharing-rules.js";
import type { AccessFile, FileKind } from "../metadata/classify.js";
import { reviewApex } from "../rules/apex.js";
import type { Finding } from "../rules/finding.js";
import { reviewDefaults } from "../rules/owd.js";
import { reviewSharingRules } from "../rules/sharing.js";
import type { Snapshot } from "../source/snapshot.js";
import { affectedFiles, type Change } from "./change.js";
import { oldVersionNotes, type StepResult } from "./step-result.js";

type ReviewStep = (change: Change) => Promise<StepResult>;

/** How to review one type of component that does not depend on other components. */
interface ComponentType<T> {
  kinds: readonly FileKind[];
  load(snapshot: Snapshot, files: readonly AccessFile[]): Promise<Loaded<T>>;
  compare(before: ReadonlyMap<string, T>, after: ReadonlyMap<string, T>): Finding[];
}

/** To review one more type of component, add it here. */
export const COMPONENT_STEPS: readonly ReviewStep[] = [
  stepFor({
    kinds: ["sharingRules", "sharingRulePart"],
    load: loadSharingRules,
    compare: reviewSharingRules,
  }),
  stepFor({ kinds: ["object"], load: loadObjects, compare: reviewDefaults }),
  stepFor({ kinds: ["apexClass", "apexMeta"], load: loadApex, compare: reviewApex }),
];

function stepFor<T>({ kinds, load, compare }: ComponentType<T>): ReviewStep {
  return async (change) => {
    const files = affectedFiles(change, ...kinds);
    const [old, now] = await Promise.all([
      load(change.before.snapshot, files.before),
      load(change.after.snapshot, files.after),
    ]);
    return {
      findings: compare(old.items, now.items),
      notes: oldVersionNotes(old.problems),
      problems: now.problems,
    };
  };
}
