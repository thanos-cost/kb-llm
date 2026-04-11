/**
 * Vault path resolution and folder structure creation.
 *
 * The vault is the Obsidian vault on disk. Inside it, we create a kb/
 * directory with a topic-first layout:
 *
 *   kb/
 *     <topic>/        - One folder per topic (self-contained)
 *       raw/          - User's raw source files (NEVER modified by the system)
 *       wiki/         - Agent-compiled wiki pages
 *       notes/        - User's personal notes (NEVER modified by the system)
 *       index.md      - Topic index (navigation for this topic)
 *     index.md        - Master index (all topics overview)
 *     prompts/        - Compilation prompt templates
 *     reports/        - Lint reports and diagnostic output
 *     log.md          - Activity log
 *     CLAUDE.md       - Skill file for agents
 *
 * createVaultStructure is idempotent -- running it multiple times is safe.
 * It uses fs.mkdir with { recursive: true } which is a no-op if the
 * directory already exists.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Top-level directories inside kb/ (not topic-specific).
 * Topic folders are created on demand by compile/ingest commands.
 */
export const KB_DIRS = ['prompts', 'reports'] as const;

/**
 * Subdirectories inside each topic folder.
 */
export const TOPIC_DIRS = ['raw', 'wiki', 'notes'] as const;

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
 * Create the base kb/ directory structure inside the vault.
 * Idempotent -- safe to call multiple times.
 * Does NOT create topic folders -- those are created on demand.
 *
 * @param vaultPath - The root path of the Obsidian vault
 */
export async function createVaultStructure(vaultPath: string): Promise<void> {
  const kbRoot = resolveKbRoot(vaultPath);

  for (const dir of KB_DIRS) {
    await fs.mkdir(path.join(kbRoot, dir), { recursive: true });
  }
}

/**
 * Create the directory structure for a single topic.
 * Idempotent -- safe to call multiple times.
 *
 * @param kbRoot - Path to the kb/ root directory
 * @param topic - The topic name
 */
export async function createTopicStructure(kbRoot: string, topic: string): Promise<void> {
  for (const dir of TOPIC_DIRS) {
    await fs.mkdir(path.join(kbRoot, topic, dir), { recursive: true });
  }
}
