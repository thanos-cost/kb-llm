/**
 * Config file management for kb-tools.
 *
 * The config file (.kbrc.json) stores the path to the user's Obsidian vault.
 * It lives at the project root (where the CLI is run from) and is read on
 * every CLI invocation to resolve vault paths.
 *
 * Key behaviors:
 * - loadConfig validates the file contents against the Zod ConfigSchema,
 *   so invalid configs are caught early with clear error messages.
 * - Missing config produces a user-friendly error telling them to run `kb init`.
 * - saveConfig validates before writing to catch programming errors.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ConfigSchema, type Config } from '../types/index.js';

/**
 * The config filename follows the Unix .xxxrc convention (.npmrc, .eslintrc).
 */
export const CONFIG_FILENAME = '.kbrc.json';

/**
 * Walk upward from startDir looking for .kbrc.json, similar to how git
 * finds .git/ regardless of which subdirectory you're in.
 */
async function findConfigDir(startDir: string): Promise<string | null> {
  let dir = path.resolve(startDir);
  const { root } = path.parse(dir);
  while (true) {
    try {
      await fs.access(path.join(dir, CONFIG_FILENAME));
      return dir;
    } catch {
      if (dir === root) return null;
      dir = path.dirname(dir);
    }
  }
}

/**
 * Load and validate the config file.
 *
 * @param projectRoot - Directory containing the config file (defaults to walking upward from cwd)
 * @returns The validated Config object
 * @throws User-friendly error if config file is missing, invalid JSON, or fails schema validation
 */
export async function loadConfig(projectRoot?: string): Promise<Config> {
  const root = projectRoot ?? await findConfigDir(process.cwd()) ?? process.cwd();
  const configPath = path.join(root, CONFIG_FILENAME);

  let raw: string;
  try {
    raw = await fs.readFile(configPath, 'utf8');
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      throw new Error(
        `No configuration found. Run \`kb init\` first to set up your vault path.`,
      );
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      `Config file ${CONFIG_FILENAME} contains invalid JSON. Delete it and run \`kb init\` to recreate.`,
    );
  }

  return ConfigSchema.parse(parsed);
}

/**
 * Save a config object to the config file.
 * Validates the config against the schema before writing to catch programming errors.
 *
 * @param config - The config object to save
 * @param projectRoot - Directory to write the config file in (defaults to cwd)
 */
export async function saveConfig(config: Config, projectRoot?: string): Promise<void> {
  const root = projectRoot ?? process.cwd();
  const configPath = path.join(root, CONFIG_FILENAME);

  // Validate before writing -- catches programming errors early
  const validated = ConfigSchema.parse(config);

  await fs.writeFile(configPath, JSON.stringify(validated, null, 2) + '\n', 'utf8');
}

/**
 * Check whether a config file exists.
 *
 * @param projectRoot - Directory to check (defaults to cwd)
 * @returns true if the config file exists
 */
export async function configExists(projectRoot?: string): Promise<boolean> {
  const root = projectRoot ?? await findConfigDir(process.cwd()) ?? process.cwd();
  const configPath = path.join(root, CONFIG_FILENAME);

  try {
    await fs.access(configPath);
    return true;
  } catch {
    return false;
  }
}
