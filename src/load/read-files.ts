import type { AccessFile } from "../metadata/classify.js";
import { FileProblem } from "../source/errors.js";
import type { Content, Snapshot } from "../source/snapshot.js";
import { compareText } from "../text/compare.js";

/** A file that could not be used. */
export interface Problem {
  file: string;
  line: number | null;
  reason: string;
}

/** Components by name key, and the files that could not be used. */
export interface Loaded<T> {
  items: Map<string, T>;
  problems: Problem[];
}

/** Read each file, and keep a list of the ones that fail instead of stopping. */
export async function readFiles(
  snapshot: Snapshot,
  files: readonly AccessFile[],
  use: (file: AccessFile, bytes: Buffer) => void,
  onProblem: (file: AccessFile) => void = () => {},
): Promise<Problem[]> {
  const sorted = files.toSorted((a, b) => compareText(a.path, b.path));
  const contents = await snapshot.read(sorted.map(({ path }) => path));
  const problems: Problem[] = [];
  for (const file of sorted) {
    const content = contents.get(file.path);
    // Tracked by Git but deleted on disk.
    if (content === undefined) continue;
    try {
      use(file, bytesOf(content));
    } catch (error) {
      if (!(error instanceof FileProblem)) throw error;
      problems.push({ file: file.path, line: error.line, reason: error.reason });
      onProblem(file);
    }
  }
  return problems;
}

function bytesOf(content: Content): Buffer {
  if (Buffer.isBuffer(content)) return content;
  throw content;
}
