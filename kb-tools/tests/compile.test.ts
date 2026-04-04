/**
 * Integration tests for the compilation pipeline.
 *
 * These tests prove the full pipeline works end-to-end by mocking the
 * LLM subprocess (callClaude). This means tests run without a live Claude
 * subscription -- the mock returns a realistic CompileOutput structure
 * that the pipeline then validates, writes, and indexes.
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
import type { ClaudeResult } from '../src/lib/llm.js';

/**
 * Mock the LLM module so we never actually call the claude subprocess.
 * The mock returns a realistic CompileOutput with two concept pages,
 * a connections page, and a topic index.
 */
vi.mock('../src/lib/llm.js', () => {
  return {
    callClaude: vi.fn().mockResolvedValue({
      result: JSON.stringify({
        pages: [
          {
            filename: 'concept-alpha',
            concepts: ['Concept Alpha', 'Alpha Basics'],
            raw_sources: ['raw/test-topic/source1.md'],
            content:
              '# Concept Alpha\n\nAlpha is a foundational concept.\n\n## Details\n\nIt connects to [[concept-beta]] in important ways.\n\nSource: [[raw/test-topic/source1.md|Source 1]]\n\n## Connections\n\n- [[concept-beta]]\n',
          },
          {
            filename: 'concept-beta',
            concepts: ['Concept Beta'],
            raw_sources: ['raw/test-topic/source2.md'],
            content:
              '# Concept Beta\n\nBeta builds on alpha.\n\n## Details\n\nSee [[concept-alpha]] for the basics.\n\nSource: [[raw/test-topic/source2.md|Source 2]]\n\n## Connections\n\n- [[concept-alpha]]\n',
          },
        ],
        connections: {
          content:
            '# Connections\n\n## Overview\n\n[[concept-alpha]] and [[concept-beta]] form a core pair.\n\nAlpha provides the foundation, Beta extends it.\n',
        },
        topic_index: {
          content:
            '# Test Topic Index\n\n## Concepts\n\n- [[concept-alpha]] -- foundational concept covering basics\n- [[concept-beta]] -- builds on alpha with advanced details\n\n## Key Connections\n\nAlpha -> Beta (foundation -> extension)\n',
        },
      }),
      cost_usd: 0.05,
      is_error: false,
      duration_ms: 5000,
      duration_api_ms: 4500,
    } satisfies ClaudeResult),

    parseStructuredOutput: vi.fn().mockImplementation((result: ClaudeResult) => {
      return JSON.parse(result.result);
    }),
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
  await fs.mkdir(path.join(kbRoot, 'reports'), { recursive: true });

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
    path.join(kbRoot, 'prompts', 'compile-reference.md'),
    '# Compile Reference Wiki\n\nYou are compiling raw sources into wiki pages.\n',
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
  test('compileTopic creates wiki pages in wiki/{topic}/reference/', async () => {
    const result = await compileTopic('test-topic', vaultPath);

    expect(result.success).toBe(true);
    expect(result.pagesWritten).toBe(2);

    // Check that the concept pages were created
    const alphaPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'reference',
      'concept-alpha.md',
    );
    const betaPath = path.join(
      kbRoot,
      'wiki',
      'test-topic',
      'reference',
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
      'reference',
      'concept-alpha.md',
    );
    const content = await fs.readFile(alphaPath, 'utf8');
    const parsed = parseFrontmatter(content);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.source).toBe('agent');
      expect(parsed.data.view).toBe('reference');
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
    expect(topicState.prompt_hash['compile-reference']).toBeTruthy();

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
      'reference',
      'connections.md',
    );
    const content = await fs.readFile(connectionsPath, 'utf8');

    expect(content).toContain('# Connections');
    expect(content).toContain('concept-alpha');
    expect(content).toContain('concept-beta');
  });
});
