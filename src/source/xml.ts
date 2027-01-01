import { SaxesParser } from "saxes";
import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { decodeText } from "./decode.js";
import { FileProblem } from "./errors.js";

export interface XmlNode {
  name: string;
  /** Line of the opening tag, counted from 1. */
  line: number;
  text: string;
  children: XmlNode[];
}

type Parser = SaxesParser<{ xmlns: true; position: true }>;

const MAX_DEPTH = 50;
const MAX_NODES = 1_000_000;

/**
 * Read an XML file into a small tree. A DOCTYPE is refused, so a file cannot define entities,
 * and an entity that XML itself does not define is an error.
 */
export function parseXml(bytes: Uint8Array, expectedRoots: readonly string[]): XmlNode {
  const text = decodeText(bytes);
  const parser: Parser = new SaxesParser({ xmlns: true, position: true });
  refuseUnsafeXml(parser);
  const tree = collectTree(parser);
  parser.write(text).close();

  if (!tree.root) throw new FileProblem(FILE_PROBLEMS.empty);
  if (!expectedRoots.includes(tree.root.name)) {
    throw new FileProblem(FILE_PROBLEMS.otherType, tree.root.line);
  }
  return tree.root;
}

function refuseUnsafeXml(parser: Parser): void {
  parser.on("error", () => {
    throw new FileProblem(FILE_PROBLEMS.brokenXml, parser.line);
  });
  parser.on("doctype", () => {
    throw new FileProblem(FILE_PROBLEMS.doctype, parser.line);
  });
  parser.on("xmldecl", (declaration) => {
    if (declaration.encoding && !/^(utf-8|us-ascii)$/i.test(declaration.encoding)) {
      throw new FileProblem(FILE_PROBLEMS.otherEncoding, 1);
    }
  });
}

/** The parser fills the returned tree while it reads. */
function collectTree(parser: Parser): { root?: XmlNode } {
  const tree: { root?: XmlNode } = {};
  const openNodes: XmlNode[] = [];
  let nodeCount = 0;
  let tagLine = 1;

  parser.on("opentagstart", () => {
    tagLine = parser.line;
  });
  parser.on("opentag", (tag) => {
    nodeCount += 1;
    if (nodeCount > MAX_NODES || openNodes.length >= MAX_DEPTH) {
      throw new FileProblem(FILE_PROBLEMS.tooManyElements, parser.line);
    }
    const node: XmlNode = { name: tag.local, line: tagLine, text: "", children: [] };
    const parent = openNodes.at(-1);
    if (parent) parent.children.push(node);
    else tree.root = node;
    openNodes.push(node);
  });
  parser.on("closetag", () => {
    openNodes.pop();
  });

  const addText = (chunk: string) => {
    const node = openNodes.at(-1);
    if (node) node.text += chunk;
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  return tree;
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
  throw new FileProblem(FILE_PROBLEMS.notTrueOrFalse, node.line);
}
