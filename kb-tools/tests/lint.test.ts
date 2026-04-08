/**
 * Integration tests for the lint pipeline.
 *
 * Tests prove the full lintTopic() pipeline works end-to-end by mocking the
 * LLM subprocess (callClaudeRaw). The deterministic stages (staleness and
 * orphan detection) are tested with real file system operations. LLM-powered
 * stages (gaps, contradictions, suggestions, schema review) use mocked output.
 *
 * Each test uses an isolated temp directory simulating an Obsidian vault
 * with wiki pages, raw sources, compile state, prompts, and an index file.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createHash } from 'node:crypto';

import { lintTopic } from '../src/lib/linter.js';
import { resolveKbRoot } from '../src/lib/vault.js';

/**
 * Mock the LLM module. Returns realistic lint analysis output containing
 * Gaps, Contradictions, Suggestions, and Schema Review sections.
 */
vi.mock('../src/lib/llm.js', () => {
  return {
    callClaudeRaw: vi.fn().mockResolvedValue(
`## Gaps

- **Missing concept: Advanced Beta** -- raw/test-topic/source2.md mentions advanced beta techniques but no wiki page covers them
- **Undeveloped topic: Gamma applications** -- raw/test-topic/source1.md references gamma applications in passing but the wiki doesn't explore this

## Contradictions

- **concept-alpha vs source2.md** -- concept-alpha states "Alpha is purely theoretical" but raw/test-topic/source2.md says "Alpha has practical applications"

## Suggestions

### Questions to Investigate
- What are the practical applications of Alpha mentioned in source2?
- How does Gamma relate to the Alpha-Beta framework?

### Sources to Look For
- Academic papers on Alpha applications
- Textbooks covering the Beta-Gamma relationship

## Schema Review

- README.md convention for citations is followed consistently
- Prompt templates could benefit from explicit instructions about cross-referencing between concepts
- Consider adding a "Prerequisites" section convention to wiki pages`),
  };
});

// Temp directory management -- each test is isolated
let tmpDir: string;
let vaultPath: string;
let kbRoot: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-lint-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;
  kbRoot = resolveKbRoot(vaultPath);

  // Create vault structure
  await fs.mkdir(path.join(kbRoot, 'raw', 'test-topic'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'wiki', 'test-topic'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'index'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'prompts'), { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'notes'), { recursive: true });

  // Write wiki pages -- concept-alpha links to concept-beta, concept-beta links back
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'concept-alpha.md'),
    [
      '# Concept Alpha',
      '',
      'Alpha is a foundational concept.',
      '',
      'See [[concept-beta]] for related info.',
    ].join('\n'),
  );

  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'concept-beta.md'),
    [
      '# Concept Beta',
      '',
      'Beta builds on [[concept-alpha]].',
    ].join('\n'),
  );

  // Write an orphan page -- no other page links to it
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'concept-orphan.md'),
    [
      '# Concept Orphan',
      '',
      'This page is disconnected from the rest.',
    ].join('\n'),
  );

  // Write connections.md -- should be excluded from concept page analysis
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', 'connections.md'),
    [
      '# Connections',
      '',
      '[[concept-alpha]] relates to [[concept-beta]].',
    ].join('\n'),
  );

  // Write _topic_index -- should be excluded from concept page analysis
  await fs.writeFile(
    path.join(kbRoot, 'wiki', 'test-topic', '_topic_index.md'),
    [
      '# Topic Index',
      '',
      '- [[concept-alpha]]',
      '- [[concept-beta]]',
    ].join('\n'),
  );

  // Write raw sources
  const source1Content = '# Source 1\n\nThis covers the basics of Concept Alpha.\n';
  const source2Content = '# Source 2\n\nThis covers Concept Beta and advanced techniques.\n';

  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source1.md'),
    source1Content,
  );
  await fs.writeFile(
    path.join(kbRoot, 'raw', 'test-topic', 'source2.md'),
    source2Content,
  );

  // Write lint prompt template
  await fs.writeFile(
    path.join(kbRoot, 'prompts', 'lint.md'),
    '# Lint Prompt\n\nAudit this topic for quality.\n',
  );

  // Write README.md for schema review context
  await fs.writeFile(
    path.join(kbRoot, 'README.md'),
    '# Knowledge Base\n\nConventions and rules.\n',
  );

  // Write compile state -- source1 has MATCHING hash, source2 has DIFFERENT hash (stale)
  const source1Hash = createHash('sha256').update(source1Content).digest('hex');
  const staleHash = 'old-hash-that-doesnt-match-anymore';

  const compileState = {
    version: 1,
    last_compile: '2026-04-01T00:00:00.000Z',
    topics: {
      'test-topic': {
        sources: {
          'raw/test-topic/source1.md': {
            hash: source1Hash,  // matches -- not stale
            compiled_at: '2026-04-01T00:00:00.000Z',
            contributed_to: ['concept-alpha'],
          },
          'raw/test-topic/source2.md': {
            hash: staleHash,    // different -- stale!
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
    JSON.stringify(compileState, null, 2),
  );

  // Write topic index (for orphan detection -- it links to alpha and beta)
  await fs.writeFile(
    path.join(kbRoot, 'index', 'test-topic-index.md'),
    [
      '# Test Topic Index',
      '',
      '- [[concept-alpha]]',
      '- [[concept-beta]]',
    ].join('\n'),
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('lintTopic', () => {
  test('detects staleness when source hash differs from compile state hash', async () => {
    const result = await lintTopic('test-topic', vaultPath);

    // source2 has a stale hash -- should be detected
    expect(result.staleCount).toBe(1);
    expect(result.report).toContain('source2.md');
  });

  test('staleness detection correctly traces through contributed_to to identify affected wiki pages', async () => {
    const result = await lintTopic('test-topic', vaultPath);

    // source2 contributed to concept-beta, so the report should mention concept-beta
    expect(result.report).toContain('concept-beta');
  });

  test('detects orphan pages (pages with no inbound links, excluding connections and _-prefixed files)', async () => {
    const result = await lintTopic('test-topic', vaultPath);

    // concept-orphan has no inbound links from any page
    expect(result.orphanCount).toBe(1);
    expect(result.report).toContain('concept-orphan');
  });

  test('returns a report containing Gaps, Staleness, Orphans, Suggestions, Schema Review sections', async () => {
    const result = await lintTopic('test-topic', vaultPath);

    expect(result.report).toContain('## Staleness');
    expect(result.report).toContain('## Orphan Pages');
    expect(result.report).toContain('## Gaps');
    expect(result.report).toContain('## Suggestions');
    expect(result.report).toContain('## Schema Review');
  });

  test('saves report to reports/{topic}-lint.md', async () => {
    const result = await lintTopic('test-topic', vaultPath);

    const reportPath = path.join(kbRoot, 'reports', 'test-topic-lint.md');
    expect(result.reportPath).toBe(reportPath);

    const reportContent = await fs.readFile(reportPath, 'utf8');
    expect(reportContent).toContain('# Lint Report: test-topic');
  });

  test('appends to log.md with operation lint', async () => {
    await lintTopic('test-topic', vaultPath);

    const logPath = path.join(kbRoot, 'log.md');
    const logContent = await fs.readFile(logPath, 'utf8');
    expect(logContent).toContain('`lint`');
    expect(logContent).toContain('topic: test-topic');
  });

  test('handles topic with no compile state gracefully', async () => {
    // Remove compile state to simulate a never-compiled topic
    await fs.unlink(path.join(kbRoot, '.compile-state.json'));

    const result = await lintTopic('test-topic', vaultPath);

    // Should succeed -- staleness just can't be checked
    expect(result.success).toBe(true);
    expect(result.staleCount).toBe(0);
    expect(result.report).toContain('Staleness');
  });
});
