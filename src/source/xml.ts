import { SaxesParser } from "saxes";

export interface XmlNode {
  name: string;
  /** Line of the opening tag, counted from 1. */
  line: number;
  text: string;
  children: XmlNode[];
}

/** A file that could not be checked. The message is ours and never contains text from the file. */
export class FileProblem extends Error {
  constructor(
    readonly reason: string,
    readonly line: number | null = null,
  ) {
    super(reason);
    this.name = "FileProblem";
  }
}

const MAX_DEPTH = 50;
const MAX_NODES = 1_000_000;

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileProblem("The file is not valid UTF-8 text.");
  }
}

/**
 * Read an XML file into a small tree. A DOCTYPE is refused, so a file cannot define entities,
 * and an entity that XML itself does not define is an error.
 */
export function parseXml(bytes: Uint8Array, expectedRoots: readonly string[]): XmlNode {
  const text = decodeText(bytes);
  const parser = new SaxesParser({ xmlns: true, position: true });
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  let nodes = 0;
  let tagLine = 1;

  parser.on("error", () => {
    throw new FileProblem("The XML is broken.", parser.line);
  });
  parser.on("doctype", () => {
    throw new FileProblem(
      "The file has a DOCTYPE. Salesforce files do not need one, so it was not read.",
      parser.line,
    );
  });
  parser.on("xmldecl", (decl) => {
    if (decl.encoding && !/^(utf-8|us-ascii)$/i.test(decl.encoding)) {
      throw new FileProblem("The file declares an encoding other than UTF-8.", 1);
    }
  });
  parser.on("opentagstart", () => {
    tagLine = parser.line;
  });
  parser.on("opentag", (tag) => {
    nodes += 1;
    if (nodes > MAX_NODES || stack.length >= MAX_DEPTH) {
      throw new FileProblem("The XML has too many elements or levels.", parser.line);
    }
    const node: XmlNode = { name: tag.local, line: tagLine, text: "", children: [] };
    const parent = stack.at(-1);
    if (parent) parent.children.push(node);
    else root = node;
    stack.push(node);
  });
  const addText = (chunk: string) => {
    const node = stack.at(-1);
    if (node) node.text += chunk;
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  parser.on("closetag", () => {
    stack.pop();
  });

  parser.write(text).close();

  if (!root) throw new FileProblem("The file is empty.");
  if (!expectedRoots.includes(root.name)) {
    throw new FileProblem("The file does not contain the metadata type that its name promises.", root.line);
  }
  return root;
}

export function childrenNamed(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((child) => child.name === name);
}

export function childNamed(node: XmlNode, name: string): XmlNode | undefined {
  return node.children.find((child) => child.name === name);
}

export function childText(node: XmlNode, name: string): string | undefined {
  const text = childNamed(node, name)?.text.trim();
  return text === "" ? undefined : text;
}

/** Read a true/false element. Anything else is a problem: a guess could hide access. */
export function booleanOf(node: XmlNode): boolean {
  const text = node.text.trim().toLowerCase();
  if (text === "true" || text === "1") return true;
  if (text === "false" || text === "0") return false;
  throw new FileProblem("A value that must be true or false is something else.", node.line);
}
