import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CompileStateSchema, EMPTY_STATE } from '../src/types/index.js';
import { readState, writeState } from '../src/lib/state.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

/**
 * Tests for compile state schema validation and read/write helpers.
 *
 * The compile state file (.compile-state.json) tracks which raw sources
 * have been compiled, their hashes, and contribution maps. It follows the
 * "compiler" metaphor: raw sources are "source code," wiki pages are
 * "build artifacts," and the state file is the "build cache."
 */

describe('EMPTY_STATE', () => {
  it('has version 1 and empty topics object', () => {
    expect(EMPTY_STATE.version).toBe(1);
    expect(EMPTY_STATE.topics).toEqual({});
  });
});

describe('CompileStateSchema validation', () => {
  it('accepts a valid populated state', () => {
    const populatedState = {
      version: 1 as const,
      last_compile: '2026-04-04T12:00:00Z',
      topics: {
        'machine-learning': {
          sources: {
            'raw/ml/books/deep-learning.md': {
              hash: 'abc123def456',
              compiled_at: '2026-04-04T12:00:00Z',
              contributed_to: ['wiki/ml/reference/backprop.md'],
            },
          },
          prompt_hash: {
            'compile-reference': 'hash789',
          },
        },
      },
    };

    const result = CompileStateSchema.safeParse(populatedState);
    expect(result.success).toBe(true);
  });

  it('rejects state missing version field', () => {
    const noVersion = {
      topics: {},
    };

    const result = CompileStateSchema.safeParse(noVersion);
    expect(result.success).toBe(false);
  });
});

describe('readState and writeState', () => {
  let tmpDir: string;
  let statePath: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-state-test-'));
    statePath = path.join(tmpDir, '.compile-state.json');
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('writeState writes JSON to disk and readState reads it back identically', async () => {
    const state = {
      version: 1 as const,
      last_compile: '2026-04-04T12:00:00Z',
      topics: {
        'test-topic': {
          sources: {
            'raw/test/file.md': {
              hash: 'abc123',
              compiled_at: '2026-04-04T12:00:00Z',
              contributed_to: ['wiki/test/concept.md'],
            },
          },
          prompt_hash: {
            'compile-reference': 'xyz789',
          },
        },
      },
    };

    await writeState(statePath, state);
    const read = await readState(statePath);

    expect(read).toEqual(state);
  });

  it('readState returns EMPTY_STATE when file does not exist', async () => {
    const nonExistentPath = path.join(tmpDir, 'does-not-exist.json');
    const result = await readState(nonExistentPath);
    expect(result).toEqual(EMPTY_STATE);
  });

  it('readState returns EMPTY_STATE and logs warning when file contains corrupt JSON', async () => {
    await fs.writeFile(statePath, '{ this is not valid json !!!', 'utf8');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await readState(statePath);

    expect(result).toEqual(EMPTY_STATE);
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
