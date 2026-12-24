import type { Comparison, State } from "../project.js";
import type { Review } from "../review.js";
import type { Finding, Severity } from "../rules/catalog.js";
import { LIMITS } from "./limits.js";
import { code } from "./sanitize.js";
import type { Verdict } from "./verdict.js";

const MAX_LISTED = 25;
const MAX_FILES_LISTED = 15;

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

function describeState({ name, commit }: State): string {
  return commit === null ? name : `${code(name)} (${commit.slice(0, 7)})`;
}

function describeFinding(finding: Finding, number: number): string {
  const more = finding.accessCount - finding.access.length;
  const access = `${finding.access.map(code).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  const type = TYPE_LABEL[finding.grantedBy.type] ?? finding.grantedBy.type;
  const place = finding.line === null ? finding.file : `${finding.file}:${finding.line}`;
  const lines = [
    `${number}. **${finding.severity} ${finding.rule}** ${type} ${code(finding.grantedBy.name)}: ${access}`,
    `   - Where: ${code(place)}`,
    `   - Why: ${finding.reason}`,
    `   - Fix: ${finding.fix}`,
  ];
  if (finding.alsoThrough.length > 0)
    lines.push(`   - Also through: ${finding.alsoThrough.map(code).join(", ")}`);
  return lines.join("\n");
}

function section(title: string, lines: readonly string[]): string[] {
  return lines.length > 0 ? [`## ${title}`, lines.join("\n")] : [];
}

/** A short report for people. It lists what can stop the release, and only counts the rest. */
export function releaseReport({ base, head, fromSplit }: Comparison, review: Review): string {
  const { counts, verdict } = review;
  const blocking = review.findings.filter(({ severity }) => isBlocking(severity));
  const listed = blocking.slice(0, MAX_LISTED);
  const numbered = listed.map((finding, index) => ({ finding, text: describeFinding(finding, index + 1) }));
  const textsOf = (test: (severity: Severity) => boolean) =>
    numbered.filter(({ finding }) => test(finding.severity)).map(({ text }) => text);

  const compared = `Compared ${describeState(head)} with ${describeState(base)}${fromSplit ? ", the commit where the branch started" : ""}.`;
  const files = `${review.changedFiles} access ${review.changedFiles === 1 ? "file" : "files"} changed.`;
  const rest = [
    blocking.length > listed.length
      ? `${blocking.length - listed.length} more critical, high or medium findings are not listed here.`
      : "",
    counts.low + counts.info > 0
      ? `${counts.low} low and ${counts.info} info findings are not listed here.`
      : "",
  ].filter(Boolean);

  return [
    `# Access review: ${verdict}`,
    `${VERDICT_TEXT[verdict]}${review.notChecked.length > 0 ? " Some changed files were not checked. Review them by hand." : ""}`,
    `${compared} ${files}`,
    [
      "| Critical | High | Medium | Low | Info |",
      "| --- | --- | --- | --- | --- |",
      `| ${counts.critical} | ${counts.high} | ${counts.medium} | ${counts.low} | ${counts.info} |`,
    ].join("\n"),
    ...section(
      "Stops the release",
      textsOf((severity) => severity === "critical"),
    ),
    ...section(
      "Fix or confirm",
      textsOf((severity) => severity !== "critical"),
    ),
    ...(rest.length > 0 ? [`${rest.join(" ")} Use \`review_access_changes\` to see all of them.`] : []),
    ...section("Not checked: review by hand", [
      ...review.notChecked.slice(0, MAX_FILES_LISTED).map(({ type, file }) => `- ${type}: ${code(file)}`),
      ...(review.notChecked.length > MAX_FILES_LISTED
        ? [`- and ${review.notChecked.length - MAX_FILES_LISTED} more`]
        : []),
    ]),
    ...section("Notes", [
      ...review.notes.slice(0, MAX_FILES_LISTED).map((note) => `- ${note}`),
      ...(review.notes.length > MAX_FILES_LISTED
        ? [`- and ${review.notes.length - MAX_FILES_LISTED} more`]
        : []),
    ]),
    ...section(
      "Limits",
      LIMITS.map((limit) => `- ${limit}`),
    ),
  ].join("\n\n");
}

function isBlocking(severity: Severity): boolean {
  return severity === "critical" || severity === "high" || severity === "medium";
}
