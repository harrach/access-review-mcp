import type { GitProgram } from "./git-program.js";

/** More than the line that Git writes before and after the content of each file. */
const MAX_HEADER_BYTES = 128;
const LINE_FEED = 10;

interface Batch {
  ids: Set<string>;
  bytes: number;
  result: Promise<Map<string, Buffer>>;
}

/** Reads stored files from the Git database by their id. */
export class GitObjects {
  private batch: Batch | undefined;

  constructor(private readonly program: GitProgram) {}

  /**
   * Requests that come at the same moment share one Git process, because starting a process is
   * slow. The result can contain more files than the caller asked for.
   */
  async read(ids: readonly string[], totalBytes: number): Promise<ReadonlyMap<string, Buffer>> {
    if (ids.length === 0) return new Map();
    this.batch ??= this.startBatch();
    for (const id of ids) this.batch.ids.add(id);
    this.batch.bytes += totalBytes;
    return this.batch.result;
  }

  private startBatch(): Batch {
    const batch: Batch = {
      ids: new Set(),
      bytes: 0,
      result: new Promise((resolve) => setImmediate(resolve)).then(() => {
        this.batch = undefined;
        return this.readNow([...batch.ids], batch.bytes);
      }),
    };
    return batch;
  }

  /** Filters from the project are not applied: Git returns the stored bytes. */
  private async readNow(ids: readonly string[], totalBytes: number): Promise<Map<string, Buffer>> {
    const { stdout } = await this.program.run(["cat-file", "--batch"], {
      input: `${ids.join("\n")}\n`,
      maxOutputBytes: totalBytes + ids.length * MAX_HEADER_BYTES,
    });
    return splitBatchOutput(stdout);
  }
}

/** Git writes "<id> <type> <size>", a line feed, the content and one more line feed for each file. */
function splitBatchOutput(output: Buffer): Map<string, Buffer> {
  const contents = new Map<string, Buffer>();
  let position = 0;
  while (position < output.length) {
    const headerEnd = output.indexOf(LINE_FEED, position);
    if (headerEnd < 0) break;
    const [id, type, size] = output.toString("latin1", position, headerEnd).split(" ");
    position = headerEnd + 1;
    if (!id || type !== "blob" || !size) continue;
    const contentEnd = position + Number(size);
    if (contentEnd > output.length) break;
    contents.set(id, output.subarray(position, contentEnd));
    position = contentEnd + 1;
  }
  return contents;
}
