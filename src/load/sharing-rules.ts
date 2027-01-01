import type { AccessFile } from "../metadata/classify.js";
import { readSharingRules, SHARING_PART_ROOTS, type SharingRule } from "../metadata/sharing.js";
import type { Snapshot } from "../source/snapshot.js";
import { parseXml } from "../source/xml.js";
import { type Loaded, readFiles } from "./read-files.js";

export async function loadSharingRules(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<SharingRule>> {
  const items = new Map<string, SharingRule>();
  const problems = await readFiles(snapshot, files, (file, bytes) => {
    const root = parseXml(bytes, file.kind === "sharingRulePart" ? SHARING_PART_ROOTS : ["SharingRules"]);
    for (const rule of readSharingRules(file.name, file.path, root)) items.set(rule.key, rule);
  });
  return { items, problems };
}
