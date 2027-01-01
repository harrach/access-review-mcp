import { type ApexFile, readApex, readApiVersion } from "../metadata/apex.js";
import type { AccessFile } from "../metadata/classify.js";
import { nameKey } from "../metadata/names.js";
import { FILE_PROBLEMS } from "../settings/texts/file-problems.js";
import { decodeText } from "../source/decode.js";
import { FileProblem } from "../source/errors.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Loaded, readFiles } from "./read-files.js";

/** Load Apex classes together with the API version from their -meta.xml files. */
export async function loadApex(snapshot: Snapshot, files: readonly AccessFile[]): Promise<Loaded<ApexFile>> {
  const items = new Map<string, ApexFile>();
  const versions = new Map<string, number>();
  const problems = await readFiles(snapshot, files, (file, bytes) => {
    const key = nameKey(file.name);
    if (file.kind === "apexMeta") {
      const version = readApiVersion(parseXml(bytes, ["ApexClass"]));
      if (version !== undefined) versions.set(key, version);
      return;
    }
    const source = readApex(decodeText(bytes));
    if (!source.recognized) throw new FileProblem(FILE_PROBLEMS.noApexClass);
    items.set(key, { file: file.path, source });
  });
  for (const [key, version] of versions) {
    const item = items.get(key);
    if (item) item.apiVersion = version;
  }
  return { items, problems };
}
