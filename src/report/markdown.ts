import type { ComparedStates, State } from "../project.js";
import type { Review } from "../review/review.js";
import type { Finding } from "../rules/finding.js";
import type { Counts } from "../rules/verdict.js";
import { SEVERITIES, type Severity } from "../settings/rules/section.js";
import { LIMITS } from "../settings/texts/limits.js";
import { NAMES } from "../settings/texts/names.js";
import { REPORT } from "../settings/texts/report.js";
import { fill } from "../text/fill.js";
import { code } from "../text/sanitize.js";

const MAX_FINDINGS = 25;
const MAX_LINES = 15;

const TYPE_NAMES: Readonly<Record<string, string>> = NAMES.componentTypes;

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
    `# ${fill(REPORT.title, { verdict: REPORT.verdictNames[review.verdict] })}`,
    verdictText(review),
    `${describeComparison(compared)} ${describeFileCount(review.changedFiles)}`,
    countsTable(review.counts),
    ...section(REPORT.headings.stopsRelease, textsOf(listed.filter(({ isCritical }) => isCritical))),
    ...section(REPORT.headings.fixOrConfirm, textsOf(listed.filter(({ isCritical }) => !isCritical))),
    ...notListedText(important.length - listed.length, review.counts),
    ...section(
      REPORT.headings.notChecked,
      shortBulletList(review.notChecked.map(({ type, file }) => `${type}: ${code(file)}`)),
    ),
    ...section(REPORT.headings.notes, shortBulletList(review.notes)),
    ...section(REPORT.headings.limits, LIMITS.map(bullet)),
  ].join("\n\n");
}

function verdictText({ verdict, notChecked }: Review): string {
  const meaning = REPORT.verdictMeanings[verdict];
  return notChecked.length > 0 ? `${meaning} ${REPORT.someNotChecked}` : meaning;
}

function describeComparison({ base, head, fromSplit }: ComparedStates): string {
  const text = fromSplit ? REPORT.comparedWithStart : REPORT.compared;
  return fill(text, { head: describeState(head), base: describeState(base) });
}

function describeState({ name, commit }: State): string {
  return commit === null ? name : `${code(name)} (${commit.slice(0, 7)})`;
}

function describeFileCount(count: number): string {
  return fill(count === 1 ? REPORT.oneFileChanged : REPORT.filesChanged, { count: String(count) });
}

function countsTable(counts: Counts): string {
  return [
    tableRow(SEVERITIES.map((severity) => REPORT.severityColumns[severity])),
    tableRow(SEVERITIES.map(() => "---")),
    tableRow(SEVERITIES.map((severity) => String(counts[severity]))),
  ].join("\n");
}

function tableRow(cells: readonly string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function describeFinding(finding: Finding, number: number): string {
  const { severity, rule, grantedBy, file, line, reason, fix, alsoThrough } = finding;
  const notShown = finding.accessCount - finding.access.length;
  const shown = codeList(finding.access);
  const access =
    notShown > 0 ? fill(REPORT.shortenedAccess, { access: shown, count: String(notShown) }) : shown;
  const type = TYPE_NAMES[grantedBy.type] ?? grantedBy.type;
  const place = line === null ? file : `${file}:${line}`;
  return [
    `${number}. **${REPORT.severityNames[severity]} ${rule}** ${type} ${code(grantedBy.name)}: ${access}`,
    detail(fill(REPORT.finding.where, { place: code(place) })),
    detail(fill(REPORT.finding.why, { reason })),
    detail(fill(REPORT.finding.fix, { fix })),
    ...(alsoThrough.length > 0
      ? [detail(fill(REPORT.finding.alsoThrough, { groups: codeList(alsoThrough) }))]
      : []),
  ].join("\n");
}

/** A line below a finding. */
function detail(text: string): string {
  return `   ${bullet(text)}`;
}

/** Say how many findings the report leaves out. */
function notListedText(moreImportant: number, { low, info }: Counts): string[] {
  const sentences = [
    ...(moreImportant > 0 ? [fill(REPORT.importantNotListed, { count: String(moreImportant) })] : []),
    ...(low + info > 0 ? [fill(REPORT.othersNotListed, { low: String(low), info: String(info) })] : []),
  ];
  if (sentences.length === 0) return [];
  return [[...sentences, REPORT.seeAll].join(" ")];
}

/** A section without lines is left out. */
function section(title: string, lines: readonly string[]): string[] {
  return lines.length > 0 ? [`## ${title}`, lines.join("\n")] : [];
}

function shortBulletList(items: readonly string[]): string[] {
  const notShown = items.length - MAX_LINES;
  const lines = items.slice(0, MAX_LINES).map(bullet);
  return notShown > 0 ? [...lines, bullet(fill(REPORT.shortenedList, { count: String(notShown) }))] : lines;
}

function bullet(text: string): string {
  return `- ${text}`;
}

function codeList(texts: readonly string[]): string {
  return texts.map(code).join(", ");
}
