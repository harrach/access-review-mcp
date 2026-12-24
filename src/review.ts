import { nameKey } from "./access/effective.js";
import { objectOfField } from "./access/grants.js";
import { CONFIG_FILE, loadConfig } from "./config.js";
import { readApex } from "./metadata/apex.js";
import { type AccessFile, classify, type FileKind, notCheckedType } from "./metadata/classify.js";
import type { Container } from "./metadata/container.js";
import type { PermissionSetGroup } from "./metadata/group.js";
import {
  loadClassifiedFields,
  loadContainers,
  loadGroups,
  loadObjects,
  loadSharingRules,
  type Problem,
} from "./metadata/load.js";
import { cleanPath, code, quotePath } from "./report/sanitize.js";
import { type Counts, countFindings, type Verdict, verdictFor } from "./report/verdict.js";
import { type AccessState, reviewAccess } from "./rules/access.js";
import { type ApexFile, reviewApex } from "./rules/apex.js";
import type { Finding } from "./rules/catalog.js";
import { finding } from "./rules/finding.js";
import { compareFindings, compareText } from "./rules/order.js";
import { reviewDefaults } from "./rules/owd.js";
import { sensitiveFieldTest } from "./rules/sensitive.js";
import { reviewSharingRules } from "./rules/sharing.js";
import { changedPaths, type Snapshot } from "./source/snapshot.js";
import { decodeText, FileProblem, parseXml } from "./source/xml.js";

export interface Review {
  verdict: Verdict;
  counts: Counts;
  findings: Finding[];
  /** Access files that are new, gone or different. */
  changedFiles: number;
  removedAccess: number;
  /** Changed files that also decide access, but that this version does not read. */
  notChecked: Array<{ type: string; file: string }>;
  notes: string[];
}

const PERMISSION_KINDS: ReadonlySet<FileKind> = new Set([
  "permissionSet",
  "permissionSetPart",
  "mutingPermissionSet",
  "permissionSetGroup",
]);

/** All files of the kinds that we read, by path. */
export function accessFiles(snapshot: Snapshot): AccessFile[] {
  return [...snapshot.entries.keys()].flatMap((path) => classify(path) ?? []);
}

/** Use the old version of everything that cannot be read now, so that nothing looks removed. */
function withoutBroken<T extends { broken: boolean }>(
  now: Map<string, T>,
  old: ReadonlyMap<string, T>,
): Map<string, T> {
  const result = new Map<string, T>();
  for (const [key, item] of now) result.set(key, item.broken ? (old.get(key) ?? item) : item);
  return result;
}

/**
 * The same for permission sets and profiles, which can have many files. New access in the files
 * that can be read is still found.
 */
function mergeBroken(
  now: Map<string, Container>,
  old: ReadonlyMap<string, Container>,
): Map<string, Container> {
  const result = new Map<string, Container>();
  for (const [key, item] of now) {
    const was = old.get(key);
    if (!item.broken || !was) result.set(key, item);
    else {
      result.set(key, {
        ...item,
        grants: new Map([...was.grants, ...item.grants]),
        sessionBased: item.mainFiles > 0 ? item.sessionBased : was.sessionBased,
      });
    }
  }
  return result;
}

class Reviewer {
  readonly findings: Finding[] = [];
  readonly notes: string[] = [];
  private readonly reportedProblems = new Set<string>();

  constructor(
    private readonly before: Snapshot,
    private readonly after: Snapshot,
    private readonly changed: ReadonlySet<string>,
    private readonly beforeFiles: readonly AccessFile[],
    private readonly afterFiles: readonly AccessFile[],
  ) {}

  /** A file that cannot be read now is a finding. An old version that cannot be read is a note. */
  problems(now: readonly Problem[], old: readonly Problem[] = []): void {
    for (const problem of now) {
      if (this.reportedProblems.has(problem.file)) continue;
      this.reportedProblems.add(problem.file);
      this.findings.push(
        finding({
          rule: "CHK-01",
          file: problem.file,
          line: problem.line,
          type: "File",
          name: problem.file.split("/").at(-1) ?? problem.file,
          access: ["unknown"],
          reason: `${problem.reason} Its access is not part of this review.`,
        }),
      );
    }
    for (const { file } of old) {
      this.notes.push(
        `The old version of ${quotePath(file)} could not be read, so all of its access is shown as new.`,
      );
    }
  }

  /** All files, in both states, of every component that has at least one changed file. */
  private affected(...kinds: FileKind[]): { old: AccessFile[]; now: AccessFile[] } {
    const wanted = new Set(kinds);
    const old = this.beforeFiles.filter((file) => wanted.has(file.kind));
    const now = this.afterFiles.filter((file) => wanted.has(file.kind));
    const names = new Set(
      [...old, ...now].filter((file) => this.changed.has(file.path)).map((file) => nameKey(file.name)),
    );
    const affected = (file: AccessFile) => names.has(nameKey(file.name));
    return { old: old.filter(affected), now: now.filter(affected) };
  }

  async permissions(): Promise<{ before: AccessState; after: AccessState }> {
    // Groups connect permission sets with each other, so one change needs all of them.
    const isNeeded = [...this.beforeFiles, ...this.afterFiles].some(
      (file) => PERMISSION_KINDS.has(file.kind) && this.changed.has(file.path),
    );
    const load = async (snapshot: Snapshot, files: readonly AccessFile[], profileFiles: AccessFile[]) => {
      const pick = (...kinds: FileKind[]) =>
        isNeeded ? files.filter((file) => kinds.includes(file.kind)) : [];
      const [sets, muting, groups, profiles] = await Promise.all([
        loadContainers(snapshot, pick("permissionSet", "permissionSetPart")),
        loadContainers(snapshot, pick("mutingPermissionSet")),
        loadGroups(snapshot, pick("permissionSetGroup")),
        loadContainers(snapshot, profileFiles),
      ]);
      return { sets, muting, groups, profiles };
    };
    const profiles = this.affected("profile");
    const [old, now] = await Promise.all([
      load(this.before, this.beforeFiles, profiles.old),
      load(this.after, this.afterFiles, profiles.now),
    ]);
    for (const part of ["sets", "muting", "groups", "profiles"] as const) {
      this.problems(now[part].problems, old[part].problems);
    }
    const containers = (part: "sets" | "muting" | "profiles"): Map<string, Container> =>
      mergeBroken(now[part].items, old[part].items);
    return {
      before: {
        permissionSets: old.sets.items,
        mutingSets: old.muting.items,
        groups: old.groups.items,
        profiles: old.profiles.items,
      },
      after: {
        permissionSets: containers("sets"),
        mutingSets: containers("muting"),
        groups: withoutBroken<PermissionSetGroup>(now.groups.items, old.groups.items),
        profiles: containers("profiles"),
      },
    };
  }

  /** Read the classification only of fields that the new state gives access to. */
  async classifiedFields(state: AccessState): Promise<Set<string>> {
    const fields = new Set<string>();
    for (const containers of [state.permissionSets, state.profiles]) {
      for (const container of containers.values()) {
        for (const grant of container.grants.values())
          if (grant.kind === "field") fields.add(grant.target.toLowerCase());
      }
    }
    const objects = new Set([...fields].map(objectOfField));
    const needed = (file: AccessFile) =>
      (file.kind === "field" && fields.has(file.name.toLowerCase())) ||
      (file.kind === "object" &&
        !file.path.toLowerCase().endsWith("-meta.xml") &&
        objects.has(nameKey(file.name)));
    const [old, now] = await Promise.all([
      loadClassifiedFields(this.before, this.beforeFiles.filter(needed)),
      loadClassifiedFields(this.after, this.afterFiles.filter(needed)),
    ]);
    this.problems(now.problems);
    // Removing the classification in the same change must not hide the field.
    return new Set([...old.classified, ...now.classified]);
  }

  async sharing(): Promise<void> {
    const files = this.affected("sharingRules", "sharingRulePart");
    const [old, now] = await Promise.all([
      loadSharingRules(this.before, files.old),
      loadSharingRules(this.after, files.now),
    ]);
    this.problems(now.problems, old.problems);
    this.findings.push(...reviewSharingRules(old.items, now.items));
  }

  async defaults(): Promise<void> {
    const files = this.affected("object");
    const [old, now] = await Promise.all([
      loadObjects(this.before, files.old),
      loadObjects(this.after, files.now),
    ]);
    this.problems(now.problems, old.problems);
    this.findings.push(...reviewDefaults(old.items, now.items));
  }

  async apex(): Promise<void> {
    const files = this.affected("apexClass", "apexMeta");
    const [old, now] = await Promise.all([loadApex(this.before, files.old), loadApex(this.after, files.now)]);
    this.problems(now.problems, old.problems);
    for (const [key, file] of now.items) this.findings.push(...reviewApex(old.items.get(key), file));
  }
}

async function loadApex(
  snapshot: Snapshot,
  files: readonly AccessFile[],
): Promise<{ items: Map<string, ApexFile>; problems: Problem[] }> {
  const contents = await snapshot.read(files.map((file) => file.path));
  const items = new Map<string, ApexFile>();
  const versions = new Map<string, number>();
  const problems: Problem[] = [];
  for (const file of [...files].sort((a, b) => compareText(a.path, b.path))) {
    const content = contents.get(file.path);
    if (content === undefined) continue;
    const key = nameKey(file.name);
    try {
      if (!Buffer.isBuffer(content)) throw content;
      if (file.kind === "apexMeta") {
        const version = parseXml(content, ["ApexClass"]).children.find(
          (child) => child.name === "apiVersion",
        );
        const number = Number(version?.text.trim());
        if (version && Number.isFinite(number)) versions.set(key, number);
      } else {
        const source = readApex(decodeText(content));
        if (!source.recognized) throw new FileProblem("No Apex class was found in the file.");
        items.set(key, { file: file.path, source });
      }
    } catch (error) {
      if (!(error instanceof FileProblem)) throw error;
      problems.push({ file: file.path, line: error.line, reason: error.reason });
    }
  }
  for (const [key, version] of versions) {
    const item = items.get(key);
    if (item) item.apiVersion = version;
  }
  return { items, problems };
}

/** Compare two states of the project. No clock, no network, no random values: same input, same result. */
export async function review(before: Snapshot, after: Snapshot): Promise<Review> {
  const paths = [...new Set([...before.entries.keys(), ...after.entries.keys()])].sort(compareText);
  const relevant = paths.filter((path) => classify(path) || notCheckedType(path) || path === CONFIG_FILE);
  const { config, broken } = await loadConfig(before);
  before.maxFileBytes = after.maxFileBytes = config.maxFileSizeMb * 1024 * 1024;
  const changed = await changedPaths(before, after, relevant);

  const reviewer = new Reviewer(before, after, changed, accessFiles(before), accessFiles(after));
  if (changed.has(CONFIG_FILE)) {
    reviewer.notes.push(
      `This change also edits ${code(CONFIG_FILE)}. The review used the settings from before the change, so that a change cannot loosen its own review.`,
    );
  }
  if (broken) {
    reviewer.problems([
      {
        file: CONFIG_FILE,
        line: null,
        reason: "The settings from before the change are not valid. The default settings were used.",
      },
    ]);
  }

  const state = await reviewer.permissions();
  const classified = await reviewer.classifiedFields(state.after);
  const access = reviewAccess(state.before, state.after, sensitiveFieldTest(config, classified));
  reviewer.findings.push(...access.findings);
  reviewer.notes.push(...access.notes);
  if (access.missingFromProfiles > 0) {
    reviewer.notes.push(
      `Access entries that are gone from profile files without being set to false: ${access.missingFromProfiles}. The org may still have them.`,
    );
  }
  await Promise.all([reviewer.sharing(), reviewer.defaults(), reviewer.apex()]);

  const findings = reviewer.findings.sort(compareFindings);
  const counts = countFindings(findings);
  const changedFiles = [...changed].filter((path) => classify(path)).length;
  if (changed.size === 0) {
    reviewer.notes.push(
      "No access files are different between the two states. Check that you compared the right ones.",
    );
  }
  return {
    verdict: verdictFor(counts),
    counts,
    findings,
    changedFiles,
    removedAccess: access.removed,
    notChecked: [...changed]
      .flatMap((path) => {
        const type = notCheckedType(path);
        return type ? [{ type, file: cleanPath(path) }] : [];
      })
      .sort((a, b) => compareText(a.type, b.type) || compareText(a.file, b.file)),
    notes: [...new Set(reviewer.notes)].sort(compareText),
  };
}
