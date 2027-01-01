/**
 * The Markdown report. The texts of the findings are in `settings/rules`.
 *
 * Put a number after a colon, as in "Changed access files: 5". In "5 files changed", the other words
 * depend on the number, and many languages need more than two forms.
 */
export const REPORT = {
  title: "Access review: {verdict}",
  /** Only for the report. The other results and --fail-on always use the words on the left side. */
  verdictNames: {
    "no-go": "no-go",
    "go with fixes": "go with fixes",
    go: "go",
  },
  verdictMeanings: {
    "no-go": "At least one finding is critical. Do not release this change before it is fixed.",
    "go with fixes": "Fix or confirm the findings below, then release.",
    go: "No finding blocks the release.",
  },
  someNotChecked: "Some changed files were not checked. Review them by hand.",

  compared: "Compared {head} with {base}.",
  comparedWithStart: "Compared {head} with {base}, the commit where the branch started.",
  changedFiles: "Changed access files: {count}.",

  /** In the table with the numbers. */
  severityColumns: {
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
    info: "Info",
  },
  /** In a finding. */
  severityNames: {
    critical: "critical",
    high: "high",
    medium: "medium",
    low: "low",
    info: "info",
  },

  headings: {
    stopsRelease: "Stops the release",
    fixOrConfirm: "Fix or confirm",
    notChecked: "Not checked: review by hand",
    notes: "Notes",
    limits: "Limits",
  },

  finding: {
    where: "Where: {place}",
    why: "Why: {reason}",
    fix: "Fix: {fix}",
    alsoThrough: "Also through: {groups}",
  },

  shortenedAccess: "{access} (not shown: {count})",
  shortenedList: "Not shown: {count}",
  importantNotListed: "Critical, high and medium findings that are not listed here: {count}.",
  othersNotListed: "Low and info findings that are not listed here: {low} and {info}.",
  seeAll: "Use `review_access_changes` to see all of them.",
} as const;
