import * as z from "zod/v4";
import { decodeText } from "./source/decode.js";
import type { Snapshot } from "./source/snapshot.js";

export const CONFIG_FILE = ".access-review.json";

const pattern = z
  .string()
  .regex(/^[\w*]+\.[\w*]+$/, "Use Object.Field. A * stands for any characters.")
  .max(200);

const schema = z.strictObject({
  $schema: z.string().optional(),
  /** Fields to treat as sensitive, in addition to the built-in list. */
  sensitiveFields: z.array(pattern).max(1000).default([]),
  /** Fields that are not sensitive, even if the built-in list or a classification says so. */
  notSensitiveFields: z.array(pattern).max(1000).default([]),
  maxFileSizeMb: z.number().min(1).max(50).default(10),
});

export type Config = z.output<typeof schema>;

const DEFAULT_CONFIG: Config = schema.parse({});

/** The size limit before the settings are read. */
export const DEFAULT_MAX_FILE_BYTES = maxFileBytes(DEFAULT_CONFIG);

export function maxFileBytes(config: Config): number {
  return config.maxFileSizeMb * 1024 * 1024;
}

export interface LoadedConfig {
  config: Config;
  /** True when the file exists but could not be used. */
  broken: boolean;
}

export async function loadConfig(snapshot: Snapshot): Promise<LoadedConfig> {
  const content = (await snapshot.read([CONFIG_FILE])).get(CONFIG_FILE);
  if (content === undefined) return { config: DEFAULT_CONFIG, broken: false };
  if (!Buffer.isBuffer(content)) return { config: DEFAULT_CONFIG, broken: true };
  try {
    return { config: schema.parse(JSON.parse(decodeText(content))), broken: false };
  } catch {
    return { config: DEFAULT_CONFIG, broken: true };
  }
}
