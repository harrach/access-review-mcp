/** Replace comments and strings with spaces, so that only code is left and lines stay the same. */
export function blankCommentsAndStrings(source: string): string {
  const parts: string[] = [];
  let codeStart = 0;
  let position = 0;
  while (position < source.length) {
    const end = endOfTextAt(source, position);
    if (end === position) {
      position += 1;
      continue;
    }
    const blank = source.slice(position, end).replace(/[^\r\n]/g, " ");
    parts.push(source.slice(codeStart, position), blank);
    position = end;
    codeStart = end;
  }
  parts.push(source.slice(codeStart));
  return parts.join("");
}

/** End of the comment or string that starts here, or the same position when there is none. */
function endOfTextAt(source: string, start: number): number {
  if (source.startsWith("/*", start)) return endAfter(source, "*/", start + 2);
  if (source.startsWith("//", start)) {
    const lineEnd = source.indexOf("\n", start);
    return lineEnd < 0 ? source.length : lineEnd;
  }
  if (source.startsWith("'''", start)) return endAfter(source, "'''", start + 3);
  if (source.startsWith("'", start)) return endOfString(source, start);
  return start;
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
