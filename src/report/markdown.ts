import type { ComparedStates, State } from "../project.js";
import type { Review } from "../review/review.js";
import type { Finding } from "../rules/finding.js";
import type { Severity } from "../rules/settings/section.js";
import type { Counts, Verdict } from "../rules/verdict.js";
import { code } from "../text/sanitize.js";
import { LIMITS } from "./limits.js";

const MAX_FINDINGS = 25;
const MAX_LINES = 15;

const VERDICT_TEXT: Readonly<Record<Verdict, string>> = {
  "no-go": "At least one finding is critical. Do not release this change before it is fixed.",
  "go with fixes": "Fix or confirm the findings below, then release.",
  go: "No finding blocks the release.",
};

const TYPE_LABEL: Readonly<Record<string, string>> = {
  PermissionSet: "Permission set",
  PermissionSetGroup: "Permission set group",
  Profile: "Profile",
  CustomObject: "Object",
  SharingRule: "Sharing rule",
  ApexClass: "Apex class",
  File: "File",
};

const LISTED_SEVERITIES: ReadonlySet<Severity> = new Set(["critical", "high", "medium"]);

/** A short report for people. It lists what can stop the release, and only counts the rest. */
export function releaseReport(compared: ComparedStates, review: Review): string {
  const important = review.findings.filter(({ severity }) => LISTED_SEVERITIES.has(severity));
  const listed = important.slice(0, MAX_FINDINGS).map((finding, index) => ({
    isCritical: finding.severity === "critical",
    text: describeFinding(finding, index + 1),
  }));
  const textsOf = (findings: typeof listed) => findings.map(({ text }) => text);

  return [
    `# Access review: ${review.verdict}`,
    verdictText(review),
    `${describeComparison(compared)} ${describeFileCount(review.changedFiles)}`,
    countsTable(review.counts),
    ...section("Stops the release", textsOf(listed.filter(({ isCritical }) => isCritical))),
    ...section("Fix or confirm", textsOf(listed.filter(({ isCritical }) => !isCritical))),
    ...notListedText(important.length - listed.length, review.counts),
    ...section(
      "Not checked: review by hand",
      shortBulletList(review.notChecked.map(({ type, file }) => `${type}: ${code(file)}`)),
    ),
    ...section("Notes", shortBulletList(review.notes)),
    ...section("Limits", LIMITS.map(bullet)),
  ].join("\n\n");
}

function verdictText({ verdict, notChecked }: Review): string {
  const warning = notChecked.length > 0 ? " Some changed files were not checked. Review them by hand." : "";
  return `${VERDICT_TEXT[verdict]}${warning}`;
}

function describeComparison({ base, head, fromSplit }: ComparedStates): string {
  const explanation = fromSplit ? ", the commit where the branch started" : "";
  return `Compared ${describeState(head)} with ${describeState(base)}${explanation}.`;
}

function describeState({ name, commit }: State): string {
  return commit === null ? name : `${code(name)} (${commit.slice(0, 7)})`;
}

function describeFileCount(count: number): string {
  return `${count} access ${count === 1 ? "file" : "files"} changed.`;
}

function countsTable(counts: Counts): string {
  return [
    "| Critical | High | Medium | Low | Info |",
    "| --- | --- | --- | --- | --- |",
    `| ${counts.critical} | ${counts.high} | ${counts.medium} | ${counts.low} | ${counts.info} |`,
  ].join("\n");
}

function describeFinding(finding: Finding, number: number): string {
  const { severity, rule, grantedBy, file, line, reason, fix, alsoThrough } = finding;
  const notShown = finding.accessCount - finding.access.length;
  const access = `${codeList(finding.access)}${notShown > 0 ? ` and ${notShown} more` : ""}`;
  const type = TYPE_LABEL[grantedBy.type] ?? grantedBy.type;
  const place = line === null ? file : `${file}:${line}`;
  return [
    `${number}. **${severity} ${rule}** ${type} ${code(grantedBy.name)}: ${access}`,
    `   - Where: ${code(place)}`,
    `   - Why: ${reason}`,
    `   - Fix: ${fix}`,
    ...(alsoThrough.length > 0 ? [`   - Also through: ${codeList(alsoThrough)}`] : []),
  ].join("\n");
}

/** Say how many findings the report leaves out. */
function notListedText(moreImportant: number, { low, info }: Counts): string[] {
  const sentences = [
    ...(moreImportant > 0
      ? [`${moreImportant} more critical, high or medium findings are not listed here.`]
      : []),
    ...(low + info > 0 ? [`${low} low and ${info} info findings are not listed here.`] : []),
  ];
  if (sentences.length === 0) return [];
  return [`${sentences.join(" ")} Use \`review_access_changes\` to see all of them.`];
}

/** A section without lines is left out. */
function section(title: string, lines: readonly string[]): string[] {
  return lines.length > 0 ? [`## ${title}`, lines.join("\n")] : [];
}

function shortBulletList(items: readonly string[]): string[] {
  const notShown = items.length - MAX_LINES;
  const lines = items.slice(0, MAX_LINES).map(bullet);
  return notShown > 0 ? [...lines, `- and ${notShown} more`] : lines;
}

function bullet(text: string): string {
  return `- ${text}`;
}

function codeList(texts: readonly string[]): string {
  return texts.map(code).join(", ");
}
