/**
 * Safety module tests -- raw boundary guard and atomic write wrapper.
 *
 * These tests verify the two most critical safety requirements:
 * - SAFE-01: The system never modifies files in any raw/ directory (raw boundary guard)
 * - SAFE-02: Atomic writes leave no partial files on failure
 *
 * In the topic-first layout, raw/ and notes/ directories live inside each
 * topic folder (e.g., kb/<topic>/raw/, kb/<topic>/notes/). The boundary
 * guards must catch writes to these directories regardless of which topic
 * they belong to.
 *
 * Each test runs in an isolated temp directory to prevent interference.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import {
  assertNotRaw,
  assertNotNotes,
  safeWrite,
  safeDelete,
  RawBoundaryError,
  NotesBoundaryError,
} from '../src/lib/safety.js';

// Each test gets a fresh temp directory simulating a vault
let tmpDir: string;
let vaultPath: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-safety-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;

  // Create the vault structure with topic-first layout
  await fs.mkdir(path.join(vaultPath, 'kb', 'test-topic', 'raw'), { recursive: true });
  await fs.mkdir(path.join(vaultPath, 'kb', 'test-topic', 'wiki'), { recursive: true });
  await fs.mkdir(path.join(vaultPath, 'kb', 'test-topic', 'notes'), { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('assertNotRaw', () => {
  it('allows write to wiki/ path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', 'concept.md');
    expect(() => assertNotRaw(target, vaultPath)).not.toThrow();
  });

  it('allows write to topic index', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'index.md');
    expect(() => assertNotRaw(target, vaultPath)).not.toThrow();
  });

  it('blocks write to raw/ path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw', 'source.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks write to raw/ subdirectory path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw', 'books', 'book.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks path traversal (../raw/file.md)', () => {
    // Start from wiki/, traverse up to topic/, then into raw/
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', '..', 'raw', 'file.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks write to the raw/ directory itself', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('includes target path in error message', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw', 'secret.md');
    try {
      assertNotRaw(target, vaultPath);
      expect.fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(RawBoundaryError);
      expect((err as RawBoundaryError).message).toContain(target);
      expect((err as RawBoundaryError).name).toBe('RawBoundaryError');
    }
  });
});

describe('assertNotNotes', () => {
  it('allows write to wiki/ path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', 'concept.md');
    expect(() => assertNotNotes(target, vaultPath)).not.toThrow();
  });

  it('allows write to topic index', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'index.md');
    expect(() => assertNotNotes(target, vaultPath)).not.toThrow();
  });

  it('blocks write to notes/ path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes', 'thought.md');
    expect(() => assertNotNotes(target, vaultPath)).toThrow(NotesBoundaryError);
  });

  it('blocks write to notes/ subdirectory path', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes', 'sub', 'thought.md');
    expect(() => assertNotNotes(target, vaultPath)).toThrow(NotesBoundaryError);
  });

  it('blocks path traversal (../notes/file.md)', () => {
    // Start from wiki/, traverse up to topic/, then into notes/
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', '..', 'notes', 'file.md');
    expect(() => assertNotNotes(target, vaultPath)).toThrow(NotesBoundaryError);
  });

  it('blocks write to the notes/ directory itself', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes');
    expect(() => assertNotNotes(target, vaultPath)).toThrow(NotesBoundaryError);
  });

  it('includes target path in error message and name is NotesBoundaryError', () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes', 'secret.md');
    try {
      assertNotNotes(target, vaultPath);
      expect.fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(NotesBoundaryError);
      expect((err as NotesBoundaryError).message).toContain(target);
      expect((err as NotesBoundaryError).name).toBe('NotesBoundaryError');
    }
  });
});

describe('safeWrite', () => {
  it('writes file content to an allowed path', async () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', 'test-page.md');
    await safeWrite(target, '# Hello World\n', vaultPath);

    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('# Hello World\n');
  });

  it('blocks write to raw/ path and creates no file', async () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw', 'protected.md');

    await expect(safeWrite(target, 'should not exist', vaultPath)).rejects.toThrow(
      RawBoundaryError,
    );

    // Verify no file was created
    await expect(fs.access(target)).rejects.toThrow();
  });

  it('blocks write to notes/ path and creates no file', async () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes', 'protected.md');

    await expect(safeWrite(target, 'should not exist', vaultPath)).rejects.toThrow(
      NotesBoundaryError,
    );

    // Verify no file was created
    await expect(fs.access(target)).rejects.toThrow();
  });

  it('is atomic -- if write fails, no file exists at target path', async () => {
    // We test atomicity by writing to a path where the parent directory
    // does not exist -- write-file-atomic should fail without leaving
    // a partial file at the target.
    const target = path.join(vaultPath, 'kb', 'test-topic', 'wiki', 'nonexistent-dir', 'page.md');

    await expect(safeWrite(target, 'content', vaultPath)).rejects.toThrow();

    // Verify no file at the target
    await expect(fs.access(target)).rejects.toThrow();
  });
});

describe('safeDelete', () => {
  it('blocks deletion of raw/ path', async () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'raw', 'important.md');

    // Create the file so we know deletion is blocked, not just missing
    await fs.writeFile(target, 'important data');

    await expect(safeDelete(target, vaultPath)).rejects.toThrow(RawBoundaryError);

    // File should still exist
    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('important data');
  });

  it('blocks deletion of notes/ path', async () => {
    const target = path.join(vaultPath, 'kb', 'test-topic', 'notes', 'personal.md');

    // Create the file so we know deletion is blocked, not just missing
    await fs.writeFile(target, 'personal thoughts');

    await expect(safeDelete(target, vaultPath)).rejects.toThrow(NotesBoundaryError);

    // File should still exist
    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('personal thoughts');
  });
});
