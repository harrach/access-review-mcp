import { nameKey } from "../access/effective.js";
import type { Content, Snapshot } from "../source/snapshot.js";
import { FileProblem, parseXml } from "../source/xml.js";
import type { AccessFile } from "./classify.js";
import {
  type Container,
  type ContainerType,
  emptyContainer,
  isContainerPart,
  readContainerFile,
} from "./container.js";
import { emptyGroup, type PermissionSetGroup, readGroup } from "./group.js";
import {
  classifiedFieldsOfObject,
  isClassifiedField,
  type ObjectAccess,
  readObjectAccess,
} from "./objects.js";
import { readSharingRules, SHARING_PART_ROOTS, type SharingRule } from "./sharing.js";

/** A file that could not be used. */
export interface Problem {
  file: string;
  line: number | null;
  reason: string;
}

export interface Loaded<T> {
  items: Map<string, T>;
  problems: Problem[];
}

function problemOf(file: string, error: unknown): Problem {
  if (error instanceof FileProblem) return { file, line: error.line, reason: error.reason };
  throw error;
}

function bytesOf(content: Content | undefined): Buffer {
  if (Buffer.isBuffer(content)) return content;
  throw content ?? new FileProblem("The file could not be opened.");
}

/** Read each file, and keep a list of the ones that fail instead of stopping. */
async function eachFile(
  snapshot: Snapshot,
  files: readonly AccessFile[],
  use: (file: AccessFile, bytes: Buffer) => void,
  onProblem: (file: AccessFile) => void = () => {},
): Promise<Problem[]> {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const contents = await snapshot.read(sorted.map((file) => file.path));
  const problems: Problem[] = [];
  for (const file of sorted) {
    // Tracked by Git but deleted on disk.
    if (!contents.has(file.path)) continue;
    try {
      use(file, bytesOf(contents.get(file.path)));
    } catch (error) {
      problems.push(problemOf(file.path, error));
      onProblem(file);
    }
  }
  return problems;
}

const CONTAINER_TYPES: Partial<Record<AccessFile["kind"], ContainerType>> = {
  permissionSet: "PermissionSet",
  permissionSetPart: "PermissionSet",
  mutingPermissionSet: "MutingPermissionSet",
  profile: "Profile",
};

export async function loadContainers(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<Container>> {
  const items = new Map<string, Container>();
  const containerOf = (file: AccessFile): Container => {
    const key = nameKey(file.name);
    const type = CONTAINER_TYPES[file.kind] as ContainerType;
    const container = items.get(key) ?? emptyContainer(type, file.name, file.path);
    if (file.kind !== "permissionSetPart" && container.mainFiles === 0) container.file = file.path;
    container.files.push(file.path);
    items.set(key, container);
    return container;
  };
  const problems = await eachFile(
    snapshot,
    files,
    (file, bytes) => {
      const container = containerOf(file);
      const isPart = file.kind === "permissionSetPart";
      const roots = isPart ? ["PermissionSet", ...partRoots(file.folder)] : [container.type];
      readContainerFile(container, file.path, parseXml(bytes, roots), { isPart, folder: file.folder });
    },
    (file) => {
      containerOf(file).broken = true;
    },
  );
  return { items, problems };
}

/** The older split format keeps one entry per file: fieldPermissions/X holds a <FieldPermission>. */
function partRoots(folder: string): string[] {
  if (!isContainerPart(folder)) return [];
  const upper = folder.charAt(0).toUpperCase() + folder.slice(1);
  return [upper, upper.replace(/s$/, ""), upper.replace(/es$/, "")];
}

export async function loadGroups(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<PermissionSetGroup>> {
  const items = new Map<string, PermissionSetGroup>();
  const problems = await eachFile(
    snapshot,
    files,
    (file, bytes) => {
      const group = readGroup(file.name, file.path, parseXml(bytes, ["PermissionSetGroup"]));
      const other = items.get(nameKey(file.name));
      // The same group in two packages: assume the wider access of the two.
      if (other) {
        const mutedThere = new Set(other.mutingSets.map((reference) => nameKey(reference.name)));
        group.permissionSets.push(...other.permissionSets);
        group.mutingSets = group.mutingSets.filter((reference) => mutedThere.has(nameKey(reference.name)));
        group.sessionBased &&= other.sessionBased;
      }
      items.set(nameKey(file.name), group);
    },
    (file) => {
      items.set(nameKey(file.name), { ...emptyGroup(file.name, file.path), broken: true });
    },
  );
  return { items, problems };
}

export async function loadSharingRules(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<SharingRule>> {
  const items = new Map<string, SharingRule>();
  const problems = await eachFile(snapshot, files, (file, bytes) => {
    const root = parseXml(bytes, file.kind === "sharingRulePart" ? SHARING_PART_ROOTS : ["SharingRules"]);
    for (const rule of readSharingRules(file.name, file.path, root)) items.set(rule.key, rule);
  });
  return { items, problems };
}

export async function loadObjects(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<Loaded<ObjectAccess>> {
  const items = new Map<string, ObjectAccess>();
  const objectOf = (file: AccessFile): ObjectAccess => {
    const key = nameKey(file.name);
    const found = items.get(key) ?? {
      name: file.name,
      file: file.path,
      internal: [],
      external: [],
      broken: false,
    };
    items.set(key, found);
    return found;
  };
  const problems = await eachFile(
    snapshot,
    files,
    (file, bytes) => readObjectAccess(objectOf(file), file.path, parseXml(bytes, ["CustomObject"])),
    (file) => {
      objectOf(file).broken = true;
    },
  );
  return { items, problems };
}

/** Names (lower case) of fields whose own classification says that they are sensitive. */
export async function loadClassifiedFields(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<{ classified: Set<string>; problems: Problem[] }> {
  const classified = new Set<string>();
  const problems = await eachFile(snapshot, files, (file, bytes) => {
    if (file.kind === "field") {
      if (isClassifiedField(parseXml(bytes, ["CustomField"]))) classified.add(file.name.toLowerCase());
    } else {
      const root = parseXml(bytes, ["CustomObject"]);
      for (const field of classifiedFieldsOfObject(file.name, root)) classified.add(field.toLowerCase());
    }
  });
  return { classified, problems };
}
