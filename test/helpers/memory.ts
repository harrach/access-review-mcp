import type { TreeEntry } from "../../src/source/git.js";
import type { Content, Snapshot } from "../../src/source/snapshot.js";
import { FileProblem } from "../../src/source/xml.js";

export type Files = Readonly<Record<string, string>>;

/** A project state that exists only in the test. */
export class MemorySnapshot implements Snapshot {
  readonly entries: ReadonlyMap<string, TreeEntry>;
  maxFileBytes = 10 * 1024 * 1024;

  constructor(private readonly files: Files) {
    this.entries = new Map(Object.keys(files).map((path) => [path, { path, type: "file" as const }]));
  }

  async read(paths: readonly string[]): Promise<Map<string, Content>> {
    const all = await this.raw(paths);
    for (const [path, content] of all) {
      if (Buffer.isBuffer(content) && content.length > this.maxFileBytes) {
        all.set(path, new FileProblem("The file is larger than the size limit."));
      }
    }
    return all;
  }

  async raw(paths: readonly string[]): Promise<Map<string, Content>> {
    return new Map(
      paths.filter((path) => path in this.files).map((path) => [path, Buffer.from(this.files[path] ?? "")]),
    );
  }
}
