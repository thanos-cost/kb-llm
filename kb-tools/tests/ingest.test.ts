/**
 * Integration tests for the ingestion pipeline.
 *
 * Tests prove the full ingestTopic() pipeline works end-to-end by mocking the
 * LLM subprocess (callClaudeRaw). The mock returns realistic ===FILE=== output
 * that simulates integrating a new source into an existing wiki, including
 * updated pages, unchanged pages, new pages, and a ===CHANGELOG=== section.
 *
 * Each test uses an isolated temp directory simulating an Obsidian vault
 * with existing wiki pages, raw sources, prompts, and compile state.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { ingestTopic } from '../src/lib/ingester.js';
import { parseFrontmatter } from '../src/lib/frontmatter.js';
import { readState } from '../src/lib/state.js';
import { resolveKbRoot } from '../src/lib/vault.js';
import { EMPTY_STATE } from '../src/types/index.js';

/**
 * Mock the LLM module. Returns output simulating an ingestion that:
 * - Updates concept-alpha with a new "Advanced Alpha" section
 * - Leaves concept-beta unchanged
 * - Creates a new concept-gamma page
 * - Updates connections and topic index to include gamma
 * - Includes a ===CHANGELOG=== section with per-page descriptions
 */
vi.mock('../src/lib/llm.js', () => {
  return {
    callClaudeRaw: vi.fn().mockResolvedValue(
`===FILE===
filename: concept-alpha
concepts: Concept Alpha, Alpha Basics, Advanced Alpha
raw_sources: raw/test-topic/source1.md, raw/test-topic/new-source.md
===CONTENT===
# Concept Alpha

Alpha is a foundational concept.

## Details

It connects to [[concept-beta]] in important ways.

Source: [[raw/test-topic/source1.md|Source 1]]

## Advanced Alpha

New information from the ingested source ([[raw/test-topic/new-source.md#advanced|New Source, Advanced]]).

This section covers advanced aspects of alpha that were introduced in the new source material.

## Connections

- [[concept-beta]]
- [[concept-gamma]]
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
filename: concept-gamma
concepts: Concept Gamma
raw_sources: raw/test-topic/new-source.md
===CONTENT===
# Concept Gamma

A new concept introduced by the ingested source.

## Overview

Gamma represents a distinct concept from the new source that has no home in existing pages ([[raw/test-topic/new-source.md#gamma|New Source, Gamma]]).

## Connections

- [[concept-alpha]]
===FILE===
filename: connections
concepts: connections
raw_sources: raw/test-topic/source1.md, raw/test-topic/source2.md, raw/test-topic/new-source.md
===CONTENT===
# Connections

## Overview

[[concept-alpha]] and [[concept-beta]] form a core pair.
[[concept-gamma]] extends the knowledge with new material.

Alpha provides the foundation, Beta extends it, Gamma adds new dimensions.
===FILE===
filename: _topic_index
concepts: Concept Alpha, Alpha Basics, Advanced Alpha, Concept Beta, Concept Gamma
raw_sources: raw/test-topic/source1.md, raw/test-topic/source2.md, raw/test-topic/new-source.md
===CONTENT===
# Test Topic Index

## Concepts

- [[concept-alpha]] -- foundational concept covering basics and advanced topics
- [[concept-beta]] -- builds on alpha with additional details
- [[concept-gamma]] -- new concept from ingested source

## Key Connections

Alpha -> Beta (foundation -> extension)
Alpha -> Gamma (foundation -> new dimension)
===CHANGELOG===
concept-alpha: Added Advanced Alpha section with data from new source
concept-beta: No changes
concept-gamma: New page -- covers gamma concept introduced in new source`),
  };
});

// Temp directory management -- each test is isolated
let tmpDir: string;
let vaultPath: string;
let kbRoot: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-ingest-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;
  kbRoot = resolveKbRoot(vaultPath);

  // Create vault structure
  await fs.mkdir(path.join(kbRoot, 'raw', 'test-topic'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'wiki', 'test-topic'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'index'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'prompts'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'notes'), { recursive: true });

  // Write EXISTING wiki pages with frontmatter (simulates prior compilation)
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'concept-alpha.md'),
    [
      '---',
      "source: agent",
      "compiled: '2026-04-01'",
      'raw_sources:',
      '  - raw/test-topic/source1.md',
      'concepts:',
      '  - Concept Alpha',
      '  - Alpha Basics',
      '---',
      '# Concept Alpha',
      '',
      'Alpha is a foundational concept.',
      '',
      '## Details',
      '',
      'It connects to [[concept-beta]] in important ways.',
      '',
      'Source: [[raw/test-topic/source1.md|Source 1]]',
      '',
      '## Connections',
      '',
      '- [[concept-beta]]',
    ].join('\n'),
  );

  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'concept-beta.md'),
    [
      '---',
      "source: agent",
      "compiled: '2026-04-01'",
      'raw_sources:',
      '  - raw/test-topic/source2.md',
      'concepts:',
      '  - Concept Beta',
      '---',
      '# Concept Beta',
      '',
      'Beta builds on alpha.',
      '',
      '## Details',
      '',
      'See [[concept-alpha]] for the basics.',
      '',
      'Source: [[raw/test-topic/source2.md|Source 2]]',
      '',
      '## Connections',
      '',
      '- [[concept-alpha]]',
    ].join('\n'),
  );

  // Write existing raw sources (already compiled previously)
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source1.md'),
    '# Source 1\n\nThis covers the basics of Concept Alpha.\n',
  );
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source2.md'),
    '# Source 2\n\nThis covers Concept Beta and its relationship to Alpha.\n',
  );

  // Write the NEW source file (the one being ingested)
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
    '# New Source\n\n## Advanced\n\nAdvanced alpha information.\n\n## Gamma\n\nIntroducing concept gamma.\n',
  );

  // Write ingest prompt template
  await fs.writeFile(
    path.join(kbRoot, 'prompts', 'ingest.md'),
    '# Ingest Source\n\nYou are integrating a new source into an existing wiki.\n',
  );

  // Write compile state with existing topic (source1 and source2 already compiled)
  const existingState = {
    version: 1,
    last_compile: '2026-04-01T00:00:00.000Z',
    topics: {
      'test-topic': {
        sources: {
          'raw/test-topic/source1.md': {
            hash: 'abc123existing',
            compiled_at: '2026-04-01T00:00:00.000Z',
            contributed_to: ['concept-alpha'],
          },
          'raw/test-topic/source2.md': {
            hash: 'def456existing',
            compiled_at: '2026-04-01T00:00:00.000Z',
            contributed_to: ['concept-beta'],
          },
        },
        prompt_hash: {
          compile: 'existingprompthash',
        },
      },
    },
  };
  await fs.writeFile(
    path.join(kbRoot, '.compile-state.json'),
    JSON.stringify(existingState, null, 2),
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('ingestTopic', () => {
  test('ingestTopic updates existing wiki pages with new content', async () => {
    const result = await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    expect(result.success).toBe(true);

    // concept-alpha should have the new "Advanced Alpha" section
    const alphaPath = path.join(kbRoot, 'wiki', 'test-topic', 'concept-alpha.md');
    const alphaContent = await fs.readFile(alphaPath, 'utf8');
    expect(alphaContent).toContain('## Advanced Alpha');
    expect(alphaContent).toContain('New information from the ingested source');
  });

  test('ingestTopic creates new wiki pages', async () => {
    const result = await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    expect(result.pagesCreated).toBeGreaterThanOrEqual(1);

    // concept-gamma should exist as a new file
    const gammaPath = path.join(kbRoot, 'wiki', 'test-topic', 'concept-gamma.md');
    const gammaContent = await fs.readFile(gammaPath, 'utf8');
    expect(gammaContent).toContain('# Concept Gamma');
    expect(gammaContent).toContain('new concept');
  });

  test('ingestTopic preserves existing pages unchanged by LLM', async () => {
    // Read concept-beta body BEFORE ingestion
    const betaPathBefore = path.join(kbRoot, 'wiki', 'test-topic', 'concept-beta.md');
    const betaBeforeRaw = await fs.readFile(betaPathBefore, 'utf8');

    await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    // concept-beta body should be essentially the same content
    const betaAfterRaw = await fs.readFile(betaPathBefore, 'utf8');
    expect(betaAfterRaw).toContain('# Concept Beta');
    expect(betaAfterRaw).toContain('Beta builds on alpha.');
    expect(betaAfterRaw).toContain('See [[concept-alpha]] for the basics.');
  });

  test('ingestTopic MERGES state -- existing source hashes preserved, new source added', async () => {
    await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    const statePath = path.join(kbRoot, '.compile-state.json');
    const state = await readState(statePath);

    // Existing source1 and source2 hashes must still be present
    expect(state.topics['test-topic'].sources['raw/test-topic/source1.md']).toBeDefined();
    expect(state.topics['test-topic'].sources['raw/test-topic/source1.md'].hash).toBe('abc123existing');
    expect(state.topics['test-topic'].sources['raw/test-topic/source2.md']).toBeDefined();
    expect(state.topics['test-topic'].sources['raw/test-topic/source2.md'].hash).toBe('def456existing');

    // New source hash should be added
    expect(state.topics['test-topic'].sources['raw/test-topic/new-source.md']).toBeDefined();
    expect(state.topics['test-topic'].sources['raw/test-topic/new-source.md'].hash).toBeTruthy();
  });

  test('ingestTopic regenerates master index after ingestion', async () => {
    // Write a topic index so the master index generator has something to scan
    await fs.writeFile(
      path.join(kbRoot, 'index', 'test-topic-index.md'),
      '---\nsource: agent\ncompiled: "2026-04-01"\nraw_sources:\n  - raw/test-topic/source1.md\nconcepts:\n  - Concept Alpha\n---\n# Old Index\n',
    );

    await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    const masterPath = path.join(kbRoot, 'index', 'master-index.md');
    const masterContent = await fs.readFile(masterPath, 'utf8');
    expect(masterContent).toContain('# Master Index');
    expect(masterContent).toContain('test-topic');
  });

  test('ingestTopic appends entry to log.md', async () => {
    await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    const logPath = path.join(kbRoot, 'log.md');
    const logContent = await fs.readFile(logPath, 'utf8');
    expect(logContent).toContain('# Activity Log');
    expect(logContent).toContain('`ingest`');
    expect(logContent).toContain('topic: test-topic');
    expect(logContent).toContain('new-source.md');
  });

  test('ingestTopic returns IngestResult with changes array and change percentages', async () => {
    const result = await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    expect(result.success).toBe(true);
    expect(result.changes).toBeDefined();
    expect(result.changes.length).toBeGreaterThanOrEqual(2);

    // Should have at least one non-new change (concept-alpha updated)
    const alphaChange = result.changes.find(c => c.filename === 'concept-alpha');
    expect(alphaChange).toBeDefined();
    expect(alphaChange!.isNew).toBe(false);
    expect(alphaChange!.changePercent).toBeGreaterThan(0);

    // Should have a new page (concept-gamma)
    const gammaChange = result.changes.find(c => c.filename === 'concept-gamma');
    expect(gammaChange).toBeDefined();
    expect(gammaChange!.isNew).toBe(true);

    expect(result.pagesUpdated).toBeGreaterThanOrEqual(1);
    expect(result.pagesCreated).toBeGreaterThanOrEqual(1);
    expect(typeof result.tokenSummary).toBe('string');
  });

  test('===CHANGELOG=== section is parsed correctly and mapped to pages', async () => {
    const result = await ingestTopic(
      'test-topic',
      path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
      vaultPath,
    );

    // concept-alpha changelog should mention "Advanced Alpha"
    const alphaChange = result.changes.find(c => c.filename === 'concept-alpha');
    expect(alphaChange).toBeDefined();
    expect(alphaChange!.changelog).toContain('Advanced Alpha');

    // concept-gamma changelog should mention "New page"
    const gammaChange = result.changes.find(c => c.filename === 'concept-gamma');
    expect(gammaChange).toBeDefined();
    expect(gammaChange!.changelog).toContain('New page');

    // concept-beta changelog should mention "No changes"
    const betaChange = result.changes.find(c => c.filename === 'concept-beta');
    expect(betaChange).toBeDefined();
    expect(betaChange!.changelog).toContain('No changes');
  });

  test('ingestTopic throws when topic has no existing wiki pages AND no raw sources', async () => {
    await expect(
      ingestTopic(
        'nonexistent-topic',
        path.join(kbRoot, 'raw', 'test-topic', 'new-source.md'),
        vaultPath,
      ),
    ).rejects.toThrow();
  });
});
