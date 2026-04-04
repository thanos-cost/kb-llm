/**
 * Compile state read/write helpers.
 *
 * The .compile-state.json file is the "build cache" for the knowledge base.
 * It tracks which raw sources have been compiled, their content hashes,
 * and which wiki pages they contributed to. This enables incremental
 * compilation -- only recompile sources that have changed.
 *
 * Uses write-file-atomic for crash safety: if the process dies mid-write,
 * the previous state file remains intact rather than leaving a corrupt file.
 */

import fs from 'node:fs/promises';
import writeFileAtomic from 'write-file-atomic';
import { CompileStateSchema, EMPTY_STATE, type CompileState } from '../types/index.js';

/**
 * Read and parse the compile state file.
 *
 * - If the file doesn't exist, returns EMPTY_STATE (fresh vault).
 * - If the file contains corrupt JSON, logs a warning and returns EMPTY_STATE
 *   (the state can be rebuilt by re-hashing all raw sources).
 */
export async function readState(statePath: string): Promise<CompileState> {
  let raw: string;

  try {
    raw = await fs.readFile(statePath, 'utf8');
  } catch (err: unknown) {
    // File doesn't exist -- this is normal for a fresh vault.
    if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
      return EMPTY_STATE;
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn(`Warning: Corrupt compile state at ${statePath}. Starting fresh.`);
    return EMPTY_STATE;
  }

  const result = CompileStateSchema.safeParse(parsed);
  if (!result.success) {
    console.warn(`Warning: Invalid compile state schema at ${statePath}. Starting fresh.`);
    return EMPTY_STATE;
  }

  return result.data;
}

/**
 * Write compile state to disk atomically.
 *
 * Validates the state against the schema before writing to catch
 * programming errors early. Uses write-file-atomic so a crash during
 * write won't corrupt the existing state file.
 */
export async function writeState(statePath: string, state: CompileState): Promise<void> {
  // Validate before writing -- catch bugs early.
  CompileStateSchema.parse(state);

  const json = JSON.stringify(state, null, 2) + '\n';
  await writeFileAtomic(statePath, json, { encoding: 'utf8' });
}
