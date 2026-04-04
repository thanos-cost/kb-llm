/**
 * Safety module tests -- raw boundary guard and atomic write wrapper.
 *
 * These tests verify the two most critical safety requirements:
 * - SAFE-01: The system never modifies files in raw/ (raw boundary guard)
 * - SAFE-02: Atomic writes leave no partial files on failure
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
  safeWrite,
  safeDelete,
  RawBoundaryError,
} from '../src/lib/safety.js';

// Each test gets a fresh temp directory simulating a vault
let tmpDir: string;
let vaultPath: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-safety-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;

  // Create the vault structure that the guard checks against
  await fs.mkdir(path.join(vaultPath, 'kb', 'raw'), { recursive: true });
  await fs.mkdir(path.join(vaultPath, 'kb', 'wiki'), { recursive: true });
  await fs.mkdir(path.join(vaultPath, 'kb', 'index'), { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('assertNotRaw', () => {
  it('allows write to wiki/ path', () => {
    const target = path.join(vaultPath, 'kb', 'wiki', 'topic.md');
    expect(() => assertNotRaw(target, vaultPath)).not.toThrow();
  });

  it('allows write to index/ path', () => {
    const target = path.join(vaultPath, 'kb', 'index', 'concepts.md');
    expect(() => assertNotRaw(target, vaultPath)).not.toThrow();
  });

  it('blocks write to raw/ path', () => {
    const target = path.join(vaultPath, 'kb', 'raw', 'topic.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks write to raw/ subdirectory path', () => {
    const target = path.join(vaultPath, 'kb', 'raw', 'topic', 'book.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks path traversal (../raw/topic/file.md)', () => {
    // Start from wiki/, traverse up to kb/, then into raw/
    const target = path.join(vaultPath, 'kb', 'wiki', '..', 'raw', 'topic', 'file.md');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('blocks write to the raw/ directory itself', () => {
    const target = path.join(vaultPath, 'kb', 'raw');
    expect(() => assertNotRaw(target, vaultPath)).toThrow(RawBoundaryError);
  });

  it('includes target path in error message', () => {
    const target = path.join(vaultPath, 'kb', 'raw', 'secret.md');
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

describe('safeWrite', () => {
  it('writes file content to an allowed path', async () => {
    const target = path.join(vaultPath, 'kb', 'wiki', 'test-page.md');
    await safeWrite(target, '# Hello World\n', vaultPath);

    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('# Hello World\n');
  });

  it('blocks write to raw/ path and creates no file', async () => {
    const target = path.join(vaultPath, 'kb', 'raw', 'protected.md');

    await expect(safeWrite(target, 'should not exist', vaultPath)).rejects.toThrow(
      RawBoundaryError,
    );

    // Verify no file was created
    await expect(fs.access(target)).rejects.toThrow();
  });

  it('is atomic -- if write fails, no file exists at target path', async () => {
    // We test atomicity by writing to a path where the parent directory
    // does not exist -- write-file-atomic should fail without leaving
    // a partial file at the target.
    const target = path.join(vaultPath, 'kb', 'wiki', 'nonexistent-dir', 'page.md');

    await expect(safeWrite(target, 'content', vaultPath)).rejects.toThrow();

    // Verify no file at the target
    await expect(fs.access(target)).rejects.toThrow();
  });
});

describe('safeDelete', () => {
  it('blocks deletion of raw/ path', async () => {
    const target = path.join(vaultPath, 'kb', 'raw', 'important.md');

    // Create the file so we know deletion is blocked, not just missing
    await fs.writeFile(target, 'important data');

    await expect(safeDelete(target, vaultPath)).rejects.toThrow(RawBoundaryError);

    // File should still exist
    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('important data');
  });
});
