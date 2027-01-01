/** From most to least severe. */
export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export type Severity = (typeof SEVERITIES)[number];

export interface Rule {
  severity: Severity;
  /** What the rule finds. The rule list in the README has the same text. */
  finds: string;
  /** Why this is a finding, when the text is the same for each finding of the rule. */
  reason?: string;
  fix: string;
}

/**
 * The rules about one topic, with their messages. A name in braces, such as {from}, is a
 * placeholder: the code puts a value there.
 */
export interface Section {
  rules: Readonly<Record<string, Rule>>;
  messages: Readonly<Record<string, string>>;
}
