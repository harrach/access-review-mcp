import { childNamed, type XmlNode } from "../source/xml.js";
import { blankCommentsAndStrings } from "./apex-text.js";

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

/** One Apex file in one project state. */
export interface ApexFile {
  file: string;
  source: ApexSource;
  /** API version from the -meta.xml file, if it is known. */
  apiVersion?: number;
}

/** Find the classes in an Apex file and how each one is declared. */
export function readApex(source: string): ApexSource {
  return new DeclarationReader(blankCommentsAndStrings(source)).read();
}

/** The API version in a -meta.xml file, or undefined when it is not a number. */
export function readApiVersion(root: XmlNode): number | undefined {
  const node = childNamed(root, "apiVersion");
  const version = Number(node?.text.trim());
  return node && Number.isFinite(version) ? version : undefined;
}

/** Line ends, block marks, statement ends, and the start of a declaration. */
const TOKENS = /\n|[{};]|\b(class|interface|enum)\s+([a-z_]\w*)/gi;

/** Goes through code without comments and strings, and keeps track of the open blocks. */
class DeclarationReader {
  private readonly result: ApexSource = { classes: [], isTest: false, recognized: false };
  /** For each open block: the name of its class, or undefined when it is not the block of a class. */
  private readonly openBlocks: Array<string | undefined> = [];
  /** The class whose block starts at the next "{". */
  private declaredClass: string | undefined;
  private statementStart = 0;
  private line = 1;

  constructor(private readonly code: string) {}

  read(): ApexSource {
    for (const match of this.code.matchAll(TOKENS)) {
      if (match[0] === "\n") this.line += 1;
      else if (match[1]) this.readDeclaration(match);
      else this.readMark(match[0], match.index);
    }
    return this.result;
  }

  private readMark(mark: string, position: number): void {
    if (mark === "{") {
      this.openBlocks.push(this.declaredClass);
      this.declaredClass = undefined;
    } else if (mark === "}") {
      this.openBlocks.pop();
    }
    this.statementStart = position + 1;
  }

  private readDeclaration(match: RegExpExecArray): void {
    const [text, keyword = "", ownName = ""] = match;
    const { line } = this;
    this.line += text.split("\n").length - 1;
    // "Account.class" and similar expressions are not declarations.
    if (previousSign(this.code, match.index) === ".") return;
    const modifiers = this.code.slice(this.statementStart, match.index);
    this.statementStart = match.index + text.length;

    const isOuter = this.openBlocks.length === 0;
    if (isOuter) this.result.recognized = true;
    if (keyword.toLowerCase() !== "class" || !this.canDeclareClassHere()) return;
    if (isOuter && /@\s*istest\b/i.test(modifiers)) this.result.isTest = true;
    const name = isOuter ? ownName : `${this.openBlocks[0]}.${ownName}`;
    this.result.classes.push({ name, line, sharing: sharingOf(modifiers), isOuter });
    this.declaredClass = name;
  }

  /** Classes can only be declared at the top or directly inside the outer class. */
  private canDeclareClassHere(): boolean {
    const [outerClass] = this.openBlocks;
    return this.openBlocks.length === 0 || (this.openBlocks.length === 1 && outerClass !== undefined);
  }
}

function sharingOf(modifiers: string): SharingMode {
  const match = /\b(with|without|inherited)\s+sharing\b/i.exec(modifiers);
  return match?.[1] ? (match[1].toLowerCase() as SharingMode) : "none";
}

/** The last character before this position that is not white space. */
function previousSign(code: string, position: number): string | undefined {
  let before = position - 1;
  while (before >= 0 && /\s/.test(code.charAt(before))) before -= 1;
  return code[before];
}
