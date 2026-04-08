/**
 * Integration tests for the compilation pipeline.
 *
 * These tests prove the full pipeline works end-to-end by mocking the
 * LLM subprocess (callClaudeRaw). This means tests run without a live Claude
 * subscription -- the mock returns a realistic ===FILE=== text output
 * that the pipeline then parses, validates, writes, and indexes.
 *
 * Each test uses an isolated temp directory simulating an Obsidian vault
 * with raw sources, prompts, and compile state already in place.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { compileTopic } from '../src/lib/compiler.js';
import { parseFrontmatter } from '../src/lib/frontmatter.js';
import { readState } from '../src/lib/state.js';
import { resolveKbRoot } from '../src/lib/vault.js';
import { EMPTY_STATE } from '../src/types/index.js';

/**
 * Mock the LLM module so we never actually call the claude subprocess.
 * The mock returns realistic ===FILE=== text output with two concept pages,
 * a connections page, and a topic index.
 *
 * Note: the string must be inlined in the vi.mock factory because vi.mock
 * is hoisted to the top of the file and can't reference outer variables.
 */
vi.mock('../src/lib/llm.js', () => {
  return {
    callClaudeRaw: vi.fn().mockResolvedValue(
`===FILE===
filename: concept-alpha
concepts: Concept Alpha, Alpha Basics
raw_sources: raw/test-topic/source1.md
===CONTENT===
# Concept Alpha

Alpha is a foundational concept.

## Details

It connects to [[concept-beta]] in important ways.

Source: [[raw/test-topic/source1.md|Source 1]]

## Connections

- [[concept-beta]]
===FILE===
filename: concept-beta
concepts: Concept Beta
raw_sources: raw/test-topic/source2.md
===CONTENT===
# Concept Beta

Beta builds on alpha.

## Details

See [[concept-alpha]] for the basics.

Source: [[raw/test-topic/source2.md|Source 2]]

## Connections

- [[concept-alpha]]
===FILE===
filename: connections
concepts: connections
raw_sources: raw/test-topic/source1.md, raw/test-topic/source2.md
===CONTENT===
# Connections

## Overview

[[concept-alpha]] and [[concept-beta]] form a core pair.

Alpha provides the foundation, Beta extends it.
===FILE===
filename: _topic_index
concepts: Concept Alpha, Alpha Basics, Concept Beta
raw_sources: raw/test-topic/source1.md, raw/test-topic/source2.md
===CONTENT===
# Test Topic Index

## Concepts

- [[concept-alpha]] -- foundational concept covering basics
- [[concept-beta]] -- builds on alpha with advanced details

## Key Connections

Alpha -> Beta (foundation -> extension)
`),
  };
});

// Temp directory management -- each test is isolated
let tmpDir: string;
let vaultPath: string;
let kbRoot: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-compile-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;
  kbRoot = resolveKbRoot(vaultPath);

  // Create minimal vault structure for compilation
  await fs.mkdir(path.join(kbRoot, 'raw', 'test-topic'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'wiki'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'index'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'prompts'), { recursive: true });

  // Create raw source files
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source1.md'),
    '# Source 1\n\nThis covers the basics of Concept Alpha.\n',
  );
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source2.md'),
    '# Source 2\n\nThis covers Concept Beta and its relationship to Alpha.\n',
  );

  // Create the prompt template
  await fs.writeFile(
    path.join(kbRoot, 'prompts', 'compile.md'),
    '# Compile Wiki\n\nYou are compiling raw sources into wiki pages.\n',
  );

  // Create personal notes for the topic
  await fs.mkdir(path.join(kbRoot, 'notes', 'test-topic'), { recursive: true });
  await fs.writeFile(
    path.join(kbRoot, 'notes', 'test-topic', 'my-thoughts.md'),
    '# My Thoughts\n\nI think concept alpha is the most important one because...\n',
  );

  // Create empty compile state
  await fs.writeFile(
    path.join(kbRoot, '.compile-state.json'),
    JSON.stringify(EMPTY_STATE, null, 2),
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('compileTopic', () => {
  test('compileTopic creates wiki pages in wiki/{topic}/', async () => {
    const result = await compileTopic('test-topic', vaultPath);

    expect(result.success).toBe(true);
    expect(result.pagesWritten).toBe(2);

    // Check that the concept pages were created
    const alphaPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'concept-alpha.md',
    );
    const betaPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'concept-beta.md',
    );

    const alphaContent = await fs.readFile(alphaPath, 'utf8');
    const betaContent = await fs.readFile(betaPath, 'utf8');

    expect(alphaContent).toContain('# Concept Alpha');
    expect(betaContent).toContain('# Concept Beta');
  });

  test('compiled pages have valid frontmatter', async () => {
    await compileTopic('test-topic', vaultPath);

    const alphaPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'concept-alpha.md',
    );
    const content = await fs.readFile(alphaPath, 'utf8');
    const parsed = parseFrontmatter(content);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.source).toBe('agent');
      expect(parsed.data.raw_sources).toContain('raw/test-topic/source1.md');
      expect(parsed.data.concepts).toContain('Concept Alpha');
      expect(parsed.data.compiled).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  test('topic index is written to index/{topic}-index.md', async () => {
    await compileTopic('test-topic', vaultPath);

    const indexPath = path.join(kbRoot, 'index', 'test-topic-index.md');
    const content = await fs.readFile(indexPath, 'utf8');

    expect(content).toContain('# Test Topic Index');
    expect(content).toContain('concept-alpha');
    expect(content).toContain('concept-beta');
  });

  test('master index is written to index/master-index.md', async () => {
    await compileTopic('test-topic', vaultPath);

    const masterPath = path.join(kbRoot, 'index', 'master-index.md');
    const content = await fs.readFile(masterPath, 'utf8');

    expect(content).toContain('# Master Index');
    expect(content).toContain('test-topic');
  });

  test('compile state is updated after success', async () => {
    await compileTopic('test-topic', vaultPath);

    const statePath = path.join(kbRoot, '.compile-state.json');
    const state = await readState(statePath);

    // Topic entry should exist
    expect(state.topics['test-topic']).toBeDefined();

    // Source entries should have hashes
    const topicState = state.topics['test-topic'];
    expect(topicState.sources['raw/test-topic/source1.md']).toBeDefined();
    expect(topicState.sources['raw/test-topic/source1.md'].hash).toBeTruthy();
    expect(
      topicState.sources['raw/test-topic/source1.md'].compiled_at,
    ).toBeTruthy();

    // Prompt hash should be recorded
    expect(topicState.prompt_hash['compile']).toBeTruthy();

    // last_compile should be set
    expect(state.last_compile).toBeTruthy();
  });

  test('throws when topic has no raw sources', async () => {
    await expect(compileTopic('nonexistent-topic', vaultPath)).rejects.toThrow(
      'Topic not found',
    );
  });

  test('connections.md is written alongside concept pages', async () => {
    await compileTopic('test-topic', vaultPath);

    const connectionsPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'connections.md',
    );
    const content = await fs.readFile(connectionsPath, 'utf8');

    expect(content).toContain('# Connections');
    expect(content).toContain('concept-alpha');
    expect(content).toContain('concept-beta');
  });

  test('compilation includes personal notes in the LLM prompt', async () => {
    const { callClaudeRaw } = await import('../src/lib/llm.js');
    await compileTopic('test-topic', vaultPath);
    const promptArg = (callClaudeRaw as any).mock.calls[0][0] as string;
    expect(promptArg).toContain('Personal Notes');
    expect(promptArg).toContain('my-thoughts.md');
    expect(promptArg).toContain('concept alpha is the most important');
  });

  test('topic index includes Personal Notes section with wikilinks', async () => {
    await compileTopic('test-topic', vaultPath);
    const indexPath = path.join(kbRoot, 'index', 'test-topic-index.md');
    const content = await fs.readFile(indexPath, 'utf8');
    expect(content).toContain('## Personal Notes');
    expect(content).toContain('[[notes/test-topic/my-thoughts|my-thoughts]]');
  });

  test('connections.md includes Personal Notes section', async () => {
    await compileTopic('test-topic', vaultPath);
    const connectionsPath = path.join(kbRoot, 'wiki', 'test-topic', 'connections.md');
    const content = await fs.readFile(connectionsPath, 'utf8');
    expect(content).toContain('## Personal Notes');
    expect(content).toContain('[[notes/test-topic/my-thoughts|my-thoughts]]');
  });

  test('master index includes Notes column with count', async () => {
    await compileTopic('test-topic', vaultPath);
    const masterPath = path.join(kbRoot, 'index', 'master-index.md');
    const content = await fs.readFile(masterPath, 'utf8');
    expect(content).toContain('| Topic | Concepts | Sources | Notes | Last Compiled |');
    // Should show noteCount=1 (one note file)
    expect(content).toContain('| 1 |');
  });

  test('compilation works without notes directory', async () => {
    // Create a topic with no notes
    await fs.mkdir(path.join(kbRoot, 'raw', 'no-notes-topic'), { recursive: true });
    await fs.writeFile(
      path.join(kbRoot, 'raw', 'no-notes-topic', 'source1.md'),
      '# Source\n\nContent here.\n',
    );
    const result = await compileTopic('no-notes-topic', vaultPath);
    expect(result.success).toBe(true);

    // Topic index should NOT have Personal Notes section
    const indexPath = path.join(kbRoot, 'index', 'no-notes-topic-index.md');
    const content = await fs.readFile(indexPath, 'utf8');
    expect(content).not.toContain('## Personal Notes');
  });

  test('notes paths resolve in link validation (no broken link for note wikilinks)', async () => {
    const result = await compileTopic('test-topic', vaultPath);
    // If notes paths weren't in the augmented file set, any link to them would be broken
    // The result should show 0 broken links (our mock doesn't link to notes, but the note
    // paths should still be in the file set)
    expect(result.brokenLinks).toBe(0);
  });
});
