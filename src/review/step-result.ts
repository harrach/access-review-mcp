import type { Problem } from "../load/read-files.js";
import { type Finding, finding } from "../rules/finding.js";
import { CHECKS } from "../settings/rules/checks.js";
import { fill } from "../text/fill.js";
import { quotePath } from "../text/sanitize.js";

const { rules, messages } = CHECKS;

/** What one step of the review found. */
export interface StepResult {
  findings: Finding[];
  notes: string[];
  /** Files that cannot be read now. Each one becomes a finding at the end. */
  problems: Problem[];
}

/** Put the results of all steps together. Two steps can have a problem with the same file. */
export function combineSteps(steps: readonly StepResult[]): Omit<StepResult, "problems"> {
  const problems = steps.flatMap((step) => step.problems);
  const problemByFile = new Map(problems.map((problem) => [problem.file, problem]));
  return {
    findings: [...steps.flatMap(({ findings }) => findings), ...[...problemByFile.values()].map(unreadFile)],
    notes: steps.flatMap(({ notes }) => notes),
  };
}

/** An old version that cannot be read is only a note, because nobody can repair it now. */
export function oldVersionNotes(problems: readonly Problem[]): string[] {
  return problems.map(({ file }) => fill(messages.oldVersionUnreadable, { file: quotePath(file) }));
}

function unreadFile({ file, line, reason }: Problem): Finding {
  return finding({
    rule: "CHK-01",
    file,
    line,
    type: "File",
    name: file.split("/").at(-1) ?? file,
    access: [messages.accessOfFile],
    reason: fill(rules["CHK-01"].reason, { problem: reason }),
  });
}
