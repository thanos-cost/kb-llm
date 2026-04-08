/**
 * Vault path resolution and folder structure creation.
 *
 * The vault is the Obsidian vault on disk. Inside it, we create a kb/
 * directory with 6 subdirectories:
 *
 *   kb/
 *     raw/       - User's raw source files (NEVER modified by the system)
 *     wiki/      - Agent-compiled wiki pages
 *     index/     - Auto-generated index and concept pages
 *     prompts/   - Compilation prompt templates
 *     notes/     - User's personal notes (NEVER modified by the system)
 *     reports/   - Lint reports and diagnostic output
 *
 * createVaultStructure is idempotent -- running it multiple times is safe.
 * It uses fs.mkdir with { recursive: true } which is a no-op if the
 * directory already exists.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * The six directories that make up the kb structure inside the vault.
 * raw/ is the source of truth, notes/ are user personal notes, everything else is derived.
 */
export const KB_DIRS = ['raw', 'wiki', 'index', 'prompts', 'notes', 'reports'] as const;

/**
 * Resolve the kb/ root directory path from the vault path.
 *
 * @param vaultPath - The root path of the Obsidian vault
 * @returns The path to the kb/ directory inside the vault
 */
export function resolveKbRoot(vaultPath: string): string {
  return path.join(vaultPath, 'kb');
}

/**
 * Create the full kb/ directory structure inside the vault.
 * Idempotent -- safe to call multiple times.
 *
 * @param vaultPath - The root path of the Obsidian vault
 */
export async function createVaultStructure(vaultPath: string): Promise<void> {
  const kbRoot = resolveKbRoot(vaultPath);

  for (const dir of KB_DIRS) {
    await fs.mkdir(path.join(kbRoot, dir), { recursive: true });
  }
}
