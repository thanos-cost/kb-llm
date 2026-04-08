/**
 * Unit tests for the activity-log module.
 *
 * Tests prove:
 * - LOG-01: log.md is append-only with header created on first use
 * - LOG-02: Entry format includes operation type, topic, source, and summary
 *
 * Each test uses an isolated temp directory to avoid cross-test interference.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { appendLogEntry } from '../src/lib/activity-log.js';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-log-test-${crypto.randomUUID()}`);
  await fs.mkdir(tmpDir, { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('appendLogEntry', () => {
  test('creates log.md with header on first call and appends an ingest entry', async () => {
    await appendLogEntry(tmpDir, {
      operation: 'ingest',
      topic: 'physics',
      source: 'neutron-paper.md',
      summary: 'Added neutron cross-section data',
    });

    const logPath = path.join(tmpDir, 'log.md');
    const content = await fs.readFile(logPath, 'utf8');

    expect(content).toContain('# Activity Log');
    expect(content).toContain('`ingest`');
    expect(content).toContain('topic: physics');
    expect(content).toContain('source: neutron-paper.md');
    expect(content).toContain('Added neutron cross-section data');
  });

  test('appends to existing log.md without overwriting previous entries', async () => {
    await appendLogEntry(tmpDir, {
      operation: 'ingest',
      topic: 'physics',
      source: 'paper-a.md',
      summary: 'First ingestion',
    });

    await appendLogEntry(tmpDir, {
      operation: 'ingest',
      topic: 'chemistry',
      source: 'paper-b.md',
      summary: 'Second ingestion',
    });

    const logPath = path.join(tmpDir, 'log.md');
    const content = await fs.readFile(logPath, 'utf8');

    // Both entries must be present
    expect(content).toContain('First ingestion');
    expect(content).toContain('Second ingestion');
    expect(content).toContain('topic: physics');
    expect(content).toContain('topic: chemistry');

    // Header should appear exactly once
    const headerCount = (content.match(/# Activity Log/g) ?? []).length;
    expect(headerCount).toBe(1);
  });

  test('ingest entry format matches expected pattern', async () => {
    await appendLogEntry(tmpDir, {
      operation: 'ingest',
      topic: 'physics',
      source: 'neutron-paper.md',
      summary: 'Updated: nuclear-fission.md',
    });

    const logPath = path.join(tmpDir, 'log.md');
    const content = await fs.readFile(logPath, 'utf8');

    // Format: - **YYYY-MM-DD HH:MM** | `ingest` | topic: {topic} | source: {source}\n  {summary}\n
    const entryPattern = /- \*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2}\*\* \| `ingest` \| topic: physics \| source: neutron-paper\.md\n {2}Updated: nuclear-fission\.md\n/;
    expect(content).toMatch(entryPattern);
  });

  test('compile entry format omits source field', async () => {
    await appendLogEntry(tmpDir, {
      operation: 'compile',
      topic: 'physics',
      summary: 'Compiled 5 sources into 3 pages',
    });

    const logPath = path.join(tmpDir, 'log.md');
    const content = await fs.readFile(logPath, 'utf8');

    // Format: - **YYYY-MM-DD HH:MM** | `compile` | topic: {topic}\n  {summary}\n
    const entryPattern = /- \*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2}\*\* \| `compile` \| topic: physics\n {2}Compiled 5 sources into 3 pages\n/;
    expect(content).toMatch(entryPattern);

    // No source field for compile
    expect(content).not.toContain('source:');
  });

  test('works when log.md already has a header and multiple entries', async () => {
    // Pre-populate log.md with existing content
    const logPath = path.join(tmpDir, 'log.md');
    const existing = '# Activity Log\n\n- **2026-01-01 10:00** | `compile` | topic: math\n  Compiled 3 sources into 2 pages\n';
    await fs.writeFile(logPath, existing);

    await appendLogEntry(tmpDir, {
      operation: 'ingest',
      topic: 'physics',
      source: 'new-paper.md',
      summary: 'New ingestion entry',
    });

    const content = await fs.readFile(logPath, 'utf8');

    // Original content preserved
    expect(content).toContain('topic: math');
    expect(content).toContain('Compiled 3 sources into 2 pages');

    // New entry appended
    expect(content).toContain('topic: physics');
    expect(content).toContain('New ingestion entry');

    // Header still appears only once (no duplicate)
    const headerCount = (content.match(/# Activity Log/g) ?? []).length;
    expect(headerCount).toBe(1);
  });
});
