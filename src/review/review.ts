import { CONFIG_FILE, loadConfig, maxFileBytes } from "../config.js";
import { compareFindings, type Finding } from "../rules/finding.js";
import { type Counts, countFindings, type Verdict, verdictFor } from "../rules/verdict.js";
import type { Snapshot } from "../source/snapshot.js";
import { compareText } from "../text/compare.js";
import { code } from "../text/sanitize.js";
import { reviewAccessFiles } from "./access-step.js";
import {
  type Change,
  countChangedAccessFiles,
  findChange,
  type NotCheckedFile,
  notCheckedFiles,
} from "./change.js";
import { COMPONENT_STEPS } from "./component-steps.js";
import { combineSteps, type StepResult } from "./step-result.js";

export interface Review {
  verdict: Verdict;
  counts: Counts;
  findings: Finding[];
  /** Access files that are new, gone or different. */
  changedFiles: number;
  removedAccess: number;
  notChecked: NotCheckedFile[];
  notes: string[];
}

/** Compare two states of the project. No clock, no network, no random values: same input, same result. */
export async function review(before: Snapshot, after: Snapshot): Promise<Review> {
  const { config, broken } = await loadConfig(before);
  before.maxFileBytes = after.maxFileBytes = maxFileBytes(config);
  const change = await findChange(before, after);

  const access = await reviewAccessFiles(change, config);
  const components = await Promise.all(COMPONENT_STEPS.map((step) => step(change)));
  const { findings, notes } = combineSteps([settingsStep(change, broken), access, ...components]);

  const counts = countFindings(findings);
  return {
    verdict: verdictFor(counts),
    counts,
    findings: findings.sort(compareFindings),
    changedFiles: countChangedAccessFiles(change),
    removedAccess: access.removedAccess,
    notChecked: notCheckedFiles(change),
    notes: [...new Set([...notes, ...nothingChangedNotes(change)])].sort(compareText),
  };
}

function settingsStep({ changedPaths }: Change, isBroken: boolean): StepResult {
  const notes = changedPaths.has(CONFIG_FILE)
    ? [
        `This change also edits ${code(CONFIG_FILE)}. The review used the settings from before the change, so that a change cannot loosen its own review.`,
      ]
    : [];
  const reason = "The settings from before the change are not valid. The default settings were used.";
  return { findings: [], notes, problems: isBroken ? [{ file: CONFIG_FILE, line: null, reason }] : [] };
}

function nothingChangedNotes({ changedPaths }: Change): string[] {
  if (changedPaths.size > 0) return [];
  return ["No access files are different between the two states. Check that you compared the right ones."];
}
