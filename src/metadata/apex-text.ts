/** The start of a comment or a string. */
const TEXT_START = /\/\*|\/\/|'/g;

/** Replace comments and strings with spaces, so that only code is left and lines stay the same. */
export function blankCommentsAndStrings(source: string): string {
  const parts: string[] = [];
  let codeStart = 0;
  for (let start = nextText(source, 0); start >= 0; start = nextText(source, codeStart)) {
    const end = endOfTextAt(source, start);
    parts.push(source.slice(codeStart, start), blankLines(source.slice(start, end)));
    codeStart = end;
  }
  parts.push(source.slice(codeStart));
  return parts.join("");
}

/** Where the next comment or string starts, or -1. */
function nextText(source: string, from: number): number {
  TEXT_START.lastIndex = from;
  return TEXT_START.exec(source)?.index ?? -1;
}

/** Replacing a whole line at once is much faster than one character at a time. */
function blankLines(text: string): string {
  return text.replace(/[^\r\n]+/g, (line) => " ".repeat(line.length));
}

/** End of the comment or string that starts here. */
function endOfTextAt(source: string, start: number): number {
  if (source.startsWith("/*", start)) return endAfter(source, "*/", start + 2);
  if (source.startsWith("//", start)) {
    const lineEnd = source.indexOf("\n", start);
    return lineEnd < 0 ? source.length : lineEnd;
  }
  if (source.startsWith("'''", start)) return endAfter(source, "'''", start + 3);
  return endOfString(source, start);
}

function endAfter(source: string, mark: string, from: number): number {
  const found = source.indexOf(mark, from);
  return found < 0 ? source.length : found + mark.length;
}

function endOfString(source: string, start: number): number {
  let end = start + 1;
  while (end < source.length && source[end] !== "'") {
    const isEscape = source[end] === "\\";
    end += isEscape ? 2 : 1;
  }
  return Math.min(end + 1, source.length);
}
