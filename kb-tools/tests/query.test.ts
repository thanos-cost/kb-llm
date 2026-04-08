/**
 * Integration tests for the query pipeline.
 *
 * Tests prove the full queryTopic() pipeline works end-to-end by mocking the
 * LLM subprocess (callClaudeRaw). The mock returns a realistic markdown answer
 * with a Sources Consulted section.
 *
 * fileQueryResult is tested separately to verify it writes to raw/{topic}/reports/
 * with the correct source: query frontmatter marker.
 *
 * Each test uses an isolated temp directory simulating an Obsidian vault.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { queryTopic, fileQueryResult } from '../src/lib/querier.js';
import { resolveKbRoot } from '../src/lib/vault.js';

/**
 * Mock the LLM module. Returns a realistic markdown answer with
 * a Sources Consulted section referencing wiki pages and raw sources.
 */
vi.mock('../src/lib/llm.js', () => {
  return {
    callClaudeRaw: vi.fn().mockResolvedValue(
`# Understanding Nuclear Fission

Nuclear fission is the process by which a heavy atomic nucleus splits into two or more lighter nuclei, releasing a significant amount of energy.

## Key Concepts

- **Chain Reaction**: When a neutron strikes a fissile atom, it splits and releases more neutrons, which can strike other atoms.
- **Critical Mass**: The minimum amount of fissile material needed to sustain a chain reaction.
- **Binding Energy**: The energy that holds nucleons together in the nucleus.

## Applications

Nuclear fission is used in both power generation and weapons. Modern reactors use controlled chain reactions to produce electricity.

## Sources Consulted

- [[nuclear-basics]] -- provided foundational definitions of fission and chain reactions
- [[energy-release-mechanisms]] -- detailed the binding energy calculations
- [[raw/physics/neutron-paper.md]] -- specific neutron cross-section data not covered in wiki`),
  };
});

// Temp directory management -- each test is isolated
let tmpDir: string;
let vaultPath: string;
let kbRoot: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-query-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;
  kbRoot = resolveKbRoot(vaultPath);

  // Create vault structure
  await fs.mkdir(path.join(kbRoot, 'raw', 'physics'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'wiki', 'physics'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'index'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'prompts'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'notes'), { recursive: true });

  // Write wiki pages
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'physics', 'nuclear-basics.md'),
    [
      '---',
      'source: agent',
      "compiled: '2026-04-01'",
      'raw_sources:',
      '  - raw/physics/neutron-paper.md',
      'concepts:',
      '  - Nuclear Fission',
      '---',
      '# Nuclear Basics',
      '',
      'Nuclear fission is the process of splitting heavy atoms.',
    ].join('\n'),
  );

  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'physics', 'energy-release-mechanisms.md'),
    [
      '---',
      'source: agent',
      "compiled: '2026-04-01'",
      'raw_sources:',
      '  - raw/physics/neutron-paper.md',
      'concepts:',
      '  - Binding Energy',
      '---',
      '# Energy Release Mechanisms',
      '',
      'Energy is released through changes in binding energy.',
    ].join('\n'),
  );

  // Write topic index
  await fs.writeFile(
    path.join(kbRoot, 'index', 'physics-index.md'),
    [
      '---',
      'source: agent',
      "compiled: '2026-04-01'",
      'raw_sources:',
      '  - raw/physics/neutron-paper.md',
      'concepts:',
      '  - Nuclear Fission',
      '  - Binding Energy',
      '---',
      '# Physics Index',
      '',
      '- [[nuclear-basics]] -- foundational nuclear concepts',
      '- [[energy-release-mechanisms]] -- energy and binding energy',
    ].join('\n'),
  );

  // Write raw source
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'physics', 'neutron-paper.md'),
    '# Neutron Paper\n\nDetailed neutron cross-section data and analysis.\n',
  );

  // Write query prompt template
  await fs.writeFile(
    path.join(kbRoot, 'prompts', 'query.md'),
    '# Query Knowledge Base\n\nYou are answering a question.\n',
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('queryTopic', () => {
  test('returns a QueryResult with answer string containing synthesized content', async () => {
    const result = await queryTopic('physics', 'What is nuclear fission?', vaultPath);

    expect(result.success).toBe(true);
    expect(result.answer).toBeTruthy();
    expect(result.answer).toContain('Nuclear Fission');
    expect(typeof result.tokenSummary).toBe('string');
  });

  test('answer includes Sources Consulted section with wiki page references', async () => {
    const result = await queryTopic('physics', 'What is nuclear fission?', vaultPath);

    // Must contain a Sources Consulted section
    expect(result.answer).toMatch(/## Sources Consulted/);
    // Must reference wiki pages
    expect(result.answer).toContain('[[nuclear-basics]]');
    expect(result.answer).toContain('[[energy-release-mechanisms]]');
  });

  test('appends to log.md with operation query and the question text', async () => {
    await queryTopic('physics', 'What is nuclear fission?', vaultPath);

    const logPath = path.join(kbRoot, 'log.md');
    const logContent = await fs.readFile(logPath, 'utf8');
    expect(logContent).toContain('# Activity Log');
    expect(logContent).toContain('`query`');
    expect(logContent).toContain('topic: physics');
    expect(logContent).toContain('What is nuclear fission?');
  });

  test('throws when topic has no compiled wiki pages and no raw sources', async () => {
    await expect(
      queryTopic('nonexistent-topic', 'What is this?', vaultPath),
    ).rejects.toThrow('Topic not found');
  });
});

describe('fileQueryResult', () => {
  test('writes to raw/{topic}/reports/ with source: query frontmatter marker', async () => {
    const savedPath = await fileQueryResult(
      kbRoot,
      'physics',
      'What is nuclear fission?',
      '# Answer\n\nNuclear fission is splitting atoms.',
    );

    expect(savedPath).toContain('raw/physics/reports/');
    expect(savedPath).toContain('query-');

    const content = await fs.readFile(savedPath, 'utf8');
    expect(content).toContain('source: query');
    expect(content).toContain('question:');
    expect(content).toContain('What is nuclear fission?');
    expect(content).toContain('# Query: What is nuclear fission?');
    expect(content).toContain('Nuclear fission is splitting atoms.');
  });

  test('creates reports/ subdirectory if it does not exist', async () => {
    const reportsDir = path.join(kbRoot, 'raw', 'physics', 'reports');

    // Ensure reports/ does NOT exist before the call
    await expect(fs.access(reportsDir)).rejects.toThrow();

    await fileQueryResult(
      kbRoot,
      'physics',
      'Test question',
      'Test answer',
    );

    // Now it should exist
    await expect(fs.access(reportsDir)).resolves.toBeUndefined();
  });
});
