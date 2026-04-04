/**
 * Prompt loader tests -- reading prompt templates from the kb/prompts/ directory.
 *
 * Prompt templates are markdown files that contain the instructions for the LLM
 * during compilation. They're stored at kb/prompts/{name}.md and loaded by name.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { loadPrompt } from '../src/lib/prompt-loader.js';

let tmpDir: string;
let kbRoot: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-prompt-test-${crypto.randomUUID()}`);
  kbRoot = path.join(tmpDir, 'kb');
  await fs.mkdir(path.join(kbRoot, 'prompts'), { recursive: true });

  // Write a test prompt template
  await fs.writeFile(
    path.join(kbRoot, 'prompts', 'reference.md'),
    '# Reference Compilation Prompt\n\nCompile the sources into reference pages.\n',
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('loadPrompt', () => {
  it('reads the prompt file and returns its content', async () => {
    const content = await loadPrompt(kbRoot, 'reference');
    expect(content).toBe(
      '# Reference Compilation Prompt\n\nCompile the sources into reference pages.\n',
    );
  });

  it('throws an error with helpful message when prompt file does not exist', async () => {
    await expect(loadPrompt(kbRoot, 'nonexistent')).rejects.toThrow(
      /Prompt template not found/,
    );
  });

  it('error message mentions the file path and suggests kb init', async () => {
    try {
      await loadPrompt(kbRoot, 'missing-prompt');
      expect.fail('Should have thrown');
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain('missing-prompt.md');
      expect(msg).toContain('kb init');
    }
  });
});
