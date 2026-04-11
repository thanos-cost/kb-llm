/**
 * Safety module -- raw boundary guard and atomic write wrapper.
 *
 * This module enforces the three most critical safety invariants:
 *
 * 1. SAFE-01: raw/ directories are read-only. Any attempt to write, move,
 *    or delete a file inside any <topic>/raw/ directory throws a RawBoundaryError.
 *    In the topic-first layout, raw/ lives inside each topic folder, so we check
 *    whether the resolved path contains a /raw/ segment within the kb/ tree.
 *
 * 2. notes/ directories are read-only. Same protection as raw/ -- checks for
 *    /notes/ segments within the kb/ tree.
 *
 * 3. SAFE-02: All writes are atomic. Files are written to a temp location first,
 *    then renamed to the final path. If anything fails, no partial file remains.
 *    This is handled by the write-file-atomic library.
 *
 * Every file write operation in the system should go through safeWrite().
 * Every file delete operation should go through safeDelete().
 */

import path from 'node:path';
import writeFileAtomic from 'write-file-atomic';
import fs from 'node:fs/promises';

/**
 * Custom error thrown when code attempts to write to a protected raw/ directory.
 * Named error class so it can be caught and handled specifically.
 */
export class RawBoundaryError extends Error {
  constructor(targetPath: string) {
    super(`Write rejected: ${targetPath} is inside raw/ (protected boundary)`);
    this.name = 'RawBoundaryError';
  }
}

/**
 * Custom error thrown when code attempts to write to a protected notes/ directory.
 * Named error class so it can be caught and handled specifically.
 */
export class NotesBoundaryError extends Error {
  constructor(targetPath: string) {
    super(`Write rejected: ${targetPath} is inside notes/ (protected boundary)`);
    this.name = 'NotesBoundaryError';
  }
}

/**
 * Guard function that throws if the target path is inside any raw/ directory
 * within the kb/ tree.
 *
 * In the topic-first layout, raw/ directories live at kb/<topic>/raw/.
 * We resolve the target to an absolute path, then check if it falls within
 * any /raw/ segment under the kb root.
 *
 * @param targetPath - The path being written to (relative or absolute)
 * @param vaultPath - The root path of the Obsidian vault
 * @throws RawBoundaryError if targetPath resolves inside a raw/ directory
 */
export function assertNotRaw(targetPath: string, vaultPath: string): void {
  const resolved = path.resolve(targetPath);
  const kbRoot = path.resolve(vaultPath, 'kb');

  // Only check paths within the kb directory
  if (!resolved.startsWith(kbRoot + path.sep) && resolved !== kbRoot) return;

  // Get the path relative to kb root and check for /raw/ segments
  const relative = path.relative(kbRoot, resolved);
  const segments = relative.split(path.sep);

  // Check if 'raw' appears as a directory segment (not the first segment, which is the topic)
  for (let i = 1; i < segments.length; i++) {
    if (segments[i] === 'raw') {
      throw new RawBoundaryError(targetPath);
    }
  }
  // Also check if the target IS a raw directory (e.g., kb/topic/raw)
  if (segments.length >= 2 && segments[segments.length - 1] === 'raw') {
    throw new RawBoundaryError(targetPath);
  }
}

/**
 * Guard function that throws if the target path is inside any notes/ directory
 * within the kb/ tree.
 *
 * Same strategy as assertNotRaw but for notes/ directories.
 *
 * @param targetPath - The path being written to (relative or absolute)
 * @param vaultPath - The root path of the Obsidian vault
 * @throws NotesBoundaryError if targetPath resolves inside a notes/ directory
 */
export function assertNotNotes(targetPath: string, vaultPath: string): void {
  const resolved = path.resolve(targetPath);
  const kbRoot = path.resolve(vaultPath, 'kb');

  if (!resolved.startsWith(kbRoot + path.sep) && resolved !== kbRoot) return;

  const relative = path.relative(kbRoot, resolved);
  const segments = relative.split(path.sep);

  for (let i = 1; i < segments.length; i++) {
    if (segments[i] === 'notes') {
      throw new NotesBoundaryError(targetPath);
    }
  }
  if (segments.length >= 2 && segments[segments.length - 1] === 'notes') {
    throw new NotesBoundaryError(targetPath);
  }
}

/**
 * Write a file atomically, after verifying the target is not inside raw/ or notes/.
 *
 * The atomic write pattern: write to a temp file in the same directory,
 * then rename to the final path. If the process crashes mid-write,
 * only the temp file is left (and write-file-atomic cleans those up).
 *
 * @param targetPath - Where to write the file
 * @param content - The file content (UTF-8 string)
 * @param vaultPath - The root path of the Obsidian vault
 * @throws RawBoundaryError if targetPath is inside raw/
 * @throws NotesBoundaryError if targetPath is inside notes/
 */
export async function safeWrite(
  targetPath: string,
  content: string,
  vaultPath: string,
): Promise<void> {
  assertNotRaw(targetPath, vaultPath);
  assertNotNotes(targetPath, vaultPath);
  await writeFileAtomic(targetPath, content, { encoding: 'utf8' });
}

/**
 * Delete a file, after verifying the target is not inside raw/.
 *
 * @param targetPath - The file to delete
 * @param vaultPath - The root path of the Obsidian vault
 * @throws RawBoundaryError if targetPath is inside raw/
 * @throws NotesBoundaryError if targetPath is inside notes/
 */
export async function safeDelete(
  targetPath: string,
  vaultPath: string,
): Promise<void> {
  assertNotRaw(targetPath, vaultPath);
  assertNotNotes(targetPath, vaultPath);
  await fs.unlink(targetPath);
}
