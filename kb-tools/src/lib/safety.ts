/**
 * Safety module -- raw boundary guard and atomic write wrapper.
 *
 * This module enforces the three most critical safety invariants:
 *
 * 1. SAFE-01: The raw/ directory is read-only. Any attempt to write, move,
 *    or delete a file inside raw/ throws a RawBoundaryError. This is enforced
 *    by resolving paths to absolutes and comparing against the raw/ boundary,
 *    which catches path traversal attacks (../../raw/).
 *
 * 2. The notes/ directory is read-only. Any attempt to write, move, or delete
 *    a file inside notes/ throws a NotesBoundaryError. Same path resolution
 *    strategy as raw/ to neutralize traversal attacks.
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
 * Custom error thrown when code attempts to write to the protected raw/ directory.
 * Named error class so it can be caught and handled specifically.
 */
export class RawBoundaryError extends Error {
  constructor(targetPath: string) {
    super(`Write rejected: ${targetPath} is inside raw/ (protected boundary)`);
    this.name = 'RawBoundaryError';
  }
}

/**
 * Custom error thrown when code attempts to write to the protected notes/ directory.
 * Named error class so it can be caught and handled specifically.
 */
export class NotesBoundaryError extends Error {
  constructor(targetPath: string) {
    super(`Write rejected: ${targetPath} is inside notes/ (protected boundary)`);
    this.name = 'NotesBoundaryError';
  }
}

/**
 * Guard function that throws if the target path is inside the raw/ directory.
 *
 * Uses path.resolve() to convert to absolute paths before comparison,
 * which neutralizes path traversal attacks like ../raw/topic/file.md.
 *
 * @param targetPath - The path being written to (relative or absolute)
 * @param vaultPath - The root path of the Obsidian vault
 * @throws RawBoundaryError if targetPath resolves inside raw/
 */
export function assertNotRaw(targetPath: string, vaultPath: string): void {
  const resolved = path.resolve(targetPath);
  const rawDir = path.resolve(vaultPath, 'kb', 'raw');

  if (resolved === rawDir || resolved.startsWith(rawDir + path.sep)) {
    throw new RawBoundaryError(targetPath);
  }
}

/**
 * Guard function that throws if the target path is inside the notes/ directory.
 *
 * Uses path.resolve() to convert to absolute paths before comparison,
 * which neutralizes path traversal attacks like ../notes/topic/file.md.
 *
 * @param targetPath - The path being written to (relative or absolute)
 * @param vaultPath - The root path of the Obsidian vault
 * @throws NotesBoundaryError if targetPath resolves inside notes/
 */
export function assertNotNotes(targetPath: string, vaultPath: string): void {
  const resolved = path.resolve(targetPath);
  const notesDir = path.resolve(vaultPath, 'kb', 'notes');

  if (resolved === notesDir || resolved.startsWith(notesDir + path.sep)) {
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
