export type SharingMode = "with" | "without" | "inherited" | "none";

export interface ApexClass {
  /** "Outer" or "Outer.Inner". */
  name: string;
  line: number;
  sharing: SharingMode;
  isOuter: boolean;
}

export interface ApexSource {
  classes: ApexClass[];
  isTest: boolean;
  /** False when the file has no class, interface or enum, so it could not be understood. */
  recognized: boolean;
}

/** Replace comments and strings with spaces, so that only code is left and lines stay the same. */
export function blankCommentsAndStrings(source: string): string {
  const parts: string[] = [];
  let codeStart = 0;
  let at = 0;
  while (at < source.length) {
    const end = endOfTextAt(source, at);
    if (end === at) {
      at += 1;
      continue;
    }
    parts.push(source.slice(codeStart, at), source.slice(at, end).replace(/[^\r\n]/g, " "));
    at = end;
    codeStart = end;
  }
  parts.push(source.slice(codeStart));
  return parts.join("");
}

/** End of the comment or string that starts here, or the same position when there is none. */
function endOfTextAt(source: string, at: number): number {
  const until = (mark: string, from: number) => {
    const found = source.indexOf(mark, from);
    return found < 0 ? source.length : found + mark.length;
  };
  if (source.startsWith("/*", at)) return until("*/", at + 2);
  if (source.startsWith("//", at)) {
    const end = source.indexOf("\n", at);
    return end < 0 ? source.length : end;
  }
  if (source.startsWith("'''", at)) return until("'''", at + 3);
  if (source[at] !== "'") return at;
  let end = at + 1;
  while (end < source.length && source[end] !== "'") end += source[end] === "\\" ? 2 : 1;
  return Math.min(end + 1, source.length);
}

/** The last character before this position that is not white space. */
function previousSign(code: string, at: number): string | undefined {
  let before = at - 1;
  while (before >= 0 && /\s/.test(code.charAt(before))) before -= 1;
  return code[before];
}

function sharingOf(modifiers: string): SharingMode {
  const match = /\b(with|without|inherited)\s+sharing\b/i.exec(modifiers);
  return match?.[1] ? (match[1].toLowerCase() as SharingMode) : "none";
}

/** Find the classes in an Apex file and how each one is declared. */
export function readApex(source: string): ApexSource {
  const code = blankCommentsAndStrings(source);
  const classes: ApexClass[] = [];
  const open: Array<string | undefined> = [];
  let pending: string | undefined;
  let isTest = false;
  let recognized = false;
  let statementStart = 0;
  let line = 1;

  const tokens = /\n|[{};]|\b(class|interface|enum)\s+([a-z_]\w*)/gi;
  for (const match of code.matchAll(tokens)) {
    const text = match[0];
    const at = match.index;
    if (text === "\n") {
      line += 1;
      continue;
    }
    if (text === "{") {
      open.push(pending);
      pending = undefined;
      statementStart = at + 1;
      continue;
    }
    if (text === "}") {
      open.pop();
      statementStart = at + 1;
      continue;
    }
    if (text === ";") {
      statementStart = at + 1;
      continue;
    }

    const declaration = line;
    line += text.split("\n").length - 1;
    // "Account.class" and similar expressions are not declarations.
    if (previousSign(code, at) === ".") continue;
    const modifiers = code.slice(statementStart, at);
    statementStart = at + text.length;
    if (open.length === 0) recognized = true;
    if (match[1]?.toLowerCase() !== "class") continue;
    // Classes can only be declared at the top or directly inside the outer class.
    if (open.length > 1 || (open.length === 1 && open[0] === undefined)) continue;
    const isOuter = open.length === 0;
    const own = match[2] ?? "";
    const name = isOuter ? own : `${open[0]}.${own}`;
    if (isOuter && /@\s*istest\b/i.test(modifiers)) isTest = true;
    classes.push({ name, line: declaration, sharing: sharingOf(modifiers), isOuter });
    pending = name;
  }
  return { classes, isTest, recognized };
}
