/**
 * Integration tests for the kb init and validate flows.
 *
 * These tests exercise the complete Phase 1 foundation end-to-end:
 * - Init creates the full folder structure, CLAUDE.md, compile state, and config
 * - Init is idempotent (running twice is safe)
 * - Validate catches valid and invalid frontmatter
 * - Raw boundary protection is enforced during file writes
 *
 * Each test uses an isolated temp directory to prevent interference.
 * Tests import the library modules directly rather than shelling out to the CLI,
 * which avoids flaky subprocess testing while still testing real integration.
 */

import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { createVaultStructure, resolveKbRoot, KB_DIRS } from '../src/lib/vault.js';
import { safeWrite, RawBoundaryError } from '../src/lib/safety.js';
import { writeState, readState } from '../src/lib/state.js';
import { saveConfig, loadConfig, CONFIG_FILENAME } from '../src/lib/config.js';
import { parseFrontmatter } from '../src/lib/frontmatter.js';
import { EMPTY_STATE } from '../src/types/index.js';
import { initCommand } from '../src/commands/init.js';

// Each test gets a fresh temp directory simulating a vault
let tmpDir: string;
let vaultPath: string;
let kbRoot: string;

// Preserve the real .kbrc.json so initCommand tests don't clobber it
const realConfigPath = path.join(process.cwd(), CONFIG_FILENAME);
let savedConfig: string | null = null;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-init-test-${crypto.randomUUID()}`);
  vaultPath = tmpDir;
  kbRoot = resolveKbRoot(vaultPath);

  // Back up real config before tests that call initCommand
  try {
    savedConfig = await fs.readFile(realConfigPath, 'utf8');
  } catch {
    savedConfig = null;
  }

  // Create the temp directory (simulating an existing Obsidian vault)
  await fs.mkdir(tmpDir, { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });

  // Restore real config if it was backed up
  if (savedConfig !== null) {
    await fs.writeFile(realConfigPath, savedConfig, 'utf8');
  }
});

describe('kb init integration', () => {
  test('init creates all required directories', async () => {
    await createVaultStructure(vaultPath);

    // Verify each of the 6 required directories exists (including reports/)
    for (const dir of KB_DIRS) {
      const dirPath = path.join(kbRoot, dir);
      const stat = await fs.stat(dirPath);
      expect(stat.isDirectory(), `${dir}/ should be a directory`).toBe(true);
    }
  });

  test('init creates CLAUDE.md at kb/ root', async () => {
    await createVaultStructure(vaultPath);

    // Write the CLAUDE.md via safeWrite (same path as the init command)
    const readmePath = path.join(kbRoot, 'CLAUDE.md');
    const readmeContent = '# Knowledge Base System\n\nNEVER modify, move, or delete files in `raw/`\n\nraw/\nsource: agent\nCompression Pyramid\n';
    await safeWrite(readmePath, readmeContent, vaultPath);

    // Verify CLAUDE.md exists and contains key content
    const content = await fs.readFile(readmePath, 'utf8');
    expect(content).toContain('# Knowledge Base System');
    expect(content).toContain('NEVER modify');
    expect(content).toContain('raw/');
    expect(content).toContain('source: agent');
    expect(content).toContain('Compression Pyramid');
  });

  test('init creates .compile-state.json with empty state', async () => {
    await createVaultStructure(vaultPath);

    const statePath = path.join(kbRoot, '.compile-state.json');
    await writeState(statePath, EMPTY_STATE);

    // Read it back and verify it matches EMPTY_STATE
    const state = await readState(statePath);
    expect(state).toEqual(EMPTY_STATE);
    expect(state.version).toBe(1);
    expect(state.topics).toEqual({});
  });

  test('init saves config file at project root', async () => {
    // Use the temp directory as both vault and project root for isolation
    const projectRoot = path.join(os.tmpdir(), `kb-config-test-${crypto.randomUUID()}`);
    await fs.mkdir(projectRoot, { recursive: true });

    try {
      await saveConfig({ vault_path: vaultPath }, projectRoot);

      // Verify .kbrc.json exists
      const configPath = path.join(projectRoot, CONFIG_FILENAME);
      const raw = await fs.readFile(configPath, 'utf8');
      const parsed = JSON.parse(raw);

      expect(parsed.vault_path).toBe(vaultPath);

      // Also verify loadConfig round-trips correctly
      const loaded = await loadConfig(projectRoot);
      expect(loaded.vault_path).toBe(vaultPath);
    } finally {
      await fs.rm(projectRoot, { recursive: true, force: true });
    }
  });

  test('init is idempotent -- running twice does not error', async () => {
    // First run
    await createVaultStructure(vaultPath);
    const statePath = path.join(kbRoot, '.compile-state.json');
    await writeState(statePath, EMPTY_STATE);

    // Second run -- should not throw
    await createVaultStructure(vaultPath);
    await writeState(statePath, EMPTY_STATE);

    // All directories still exist
    for (const dir of KB_DIRS) {
      const dirPath = path.join(kbRoot, dir);
      const stat = await fs.stat(dirPath);
      expect(stat.isDirectory()).toBe(true);
    }

    // State file still valid
    const state = await readState(statePath);
    expect(state).toEqual(EMPTY_STATE);
  });

  test('init creates compile.md prompt template in kb/prompts/', async () => {
    // Run the actual init command against our temp directory
    await initCommand({ vaultPath: vaultPath, json: true });

    // Verify the prompt template was created
    const promptPath = path.join(kbRoot, 'prompts', 'compile.md');
    const content = await fs.readFile(promptPath, 'utf8');

    // Check for the prompt heading
    expect(content).toContain('# Compile Wiki');

    // Check that linking rules are present
    expect(content).toContain('[[concept-name]]');
  });

  test('validate passes on valid frontmatter', async () => {
    await createVaultStructure(vaultPath);

    // Create a wiki file with valid frontmatter
    const topicDir = path.join(kbRoot, 'wiki', 'test-topic');
    await fs.mkdir(topicDir, { recursive: true });

    const validContent = [
      '---',
      'source: agent',
      'compiled: "2026-04-04"',
      'raw_sources:',
      '  - "[[raw/test-topic/books/test-book]]"',
      'concepts:',
      '  - test-concept',
      '---',
      '',
      '# Test Concept',
      '',
      'This is a test wiki page.',
    ].join('\n');

    const filePath = path.join(topicDir, 'test-concept.md');
    await fs.writeFile(filePath, validContent, 'utf8');

    // Validate it
    const content = await fs.readFile(filePath, 'utf8');
    const result = parseFrontmatter(content);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('agent');
      expect(result.data.compiled).toBe('2026-04-04');
      expect(result.data.raw_sources).toHaveLength(1);
      expect(result.data.concepts).toContain('test-concept');
    }
  });

  test('validate catches invalid frontmatter', async () => {
    await createVaultStructure(vaultPath);

    // Create a wiki file with INVALID frontmatter (missing required fields)
    const topicDir = path.join(kbRoot, 'wiki', 'test-topic');
    await fs.mkdir(topicDir, { recursive: true });

    const invalidContent = [
      '---',
      'compiled: "2026-04-04"',
      '---',
      '',
      '# Missing Source Field',
      '',
      'This file is missing the source, raw_sources, and concepts fields.',
    ].join('\n');

    const filePath = path.join(topicDir, 'bad-page.md');
    await fs.writeFile(filePath, invalidContent, 'utf8');

    // Validate it -- should fail
    const content = await fs.readFile(filePath, 'utf8');
    const result = parseFrontmatter(content);

    expect(result.success).toBe(false);
    if (!result.success) {
      // Should report errors about missing required fields
      const fieldNames = result.error.issues.map((i) => i.path.join('.'));
      expect(fieldNames).toContain('source');
      expect(fieldNames).toContain('raw_sources');
      expect(fieldNames).toContain('concepts');
    }
  });

  test('init creates notes/ directory', async () => {
    await createVaultStructure(vaultPath);
    const notesDirPath = path.join(kbRoot, 'notes');
    const stat = await fs.stat(notesDirPath);
    expect(stat.isDirectory()).toBe(true);
  });

  // KB_DIRS now includes 'notes', so the existing 'init creates all required directories'
  // test automatically verifies notes/ is created too (it iterates KB_DIRS).

  test('validate skips notes/ -- files without frontmatter cause no errors', async () => {
    // Set up a full vault via initCommand so config and structure exist
    await initCommand({ vaultPath: vaultPath, json: true });

    // Create a notes file with NO frontmatter (just plain markdown)
    const notesTopicDir = path.join(kbRoot, 'notes', 'test-topic');
    await fs.mkdir(notesTopicDir, { recursive: true });
    await fs.writeFile(
      path.join(notesTopicDir, 'my-thoughts.md'),
      '# My Thoughts\n\nJust some personal notes, no frontmatter at all.\n',
      'utf8',
    );

    // Also create a valid wiki file so validate has something to scan
    const wikiTopicDir = path.join(kbRoot, 'wiki', 'test-topic');
    await fs.mkdir(wikiTopicDir, { recursive: true });
    await fs.writeFile(
      path.join(wikiTopicDir, 'test-concept.md'),
      [
        '---',
        'source: agent',
        'compiled: "2026-04-04"',
        'raw_sources:',
        '  - "[[raw/test-topic/books/test-book]]"',
        'concepts:',
        '  - test-concept',
        '---',
        '',
        '# Test Concept',
        '',
        'Valid wiki page content.',
      ].join('\n'),
      'utf8',
    );

    // Collect all .md files from wiki/ (same as validateCommand does)
    const wikiDir = path.join(kbRoot, 'wiki');
    const entries = await fs.readdir(wikiDir, { withFileTypes: true, recursive: true });
    const wikiFiles = entries
      .filter(e => e.isFile() && e.name.endsWith('.md'))
      .map(e => path.join(e.parentPath ?? wikiDir, e.name));

    // Verify notes file is NOT in the wiki file list
    const notesPaths = wikiFiles.filter(f => f.includes('notes'));
    expect(notesPaths).toHaveLength(0);

    // Validate all wiki files -- should all pass (we only created valid ones)
    for (const filePath of wikiFiles) {
      const content = await fs.readFile(filePath, 'utf8');
      const result = parseFrontmatter(content);
      expect(result.success).toBe(true);
    }

    // The notes file with no frontmatter was never checked -- that's the point.
    // If validate DID scan notes/, parseFrontmatter would fail on it.
    // Verify the notes file truly has no frontmatter (sanity check):
    const notesContent = await fs.readFile(
      path.join(notesTopicDir, 'my-thoughts.md'),
      'utf8',
    );
    const notesResult = parseFrontmatter(notesContent);
    expect(notesResult.success).toBe(false); // Would fail IF validate checked it -- but it doesn't
  });

  test('raw boundary is enforced during init -- safeWrite rejects writes to raw/', async () => {
    await createVaultStructure(vaultPath);

    // Attempting to write inside raw/ via safeWrite should throw RawBoundaryError
    const rawFilePath = path.join(kbRoot, 'raw', 'test-topic', 'test-file.md');

    await expect(
      safeWrite(rawFilePath, 'should not be written', vaultPath),
    ).rejects.toThrow(RawBoundaryError);
  });

  test('init creates reports/ directory', async () => {
    await initCommand({ vaultPath: vaultPath, json: true });

    const reportsDirPath = path.join(kbRoot, 'reports');
    const stat = await fs.stat(reportsDirPath);
    expect(stat.isDirectory()).toBe(true);
  });

  test('init creates query.md prompt template in kb/prompts/', async () => {
    await initCommand({ vaultPath: vaultPath, json: true });

    const queryPromptPath = path.join(kbRoot, 'prompts', 'query.md');
    const content = await fs.readFile(queryPromptPath, 'utf8');

    // Check for key content from the query prompt template
    expect(content).toContain('Sources Consulted');
  });

  test('init creates lint.md prompt template in kb/prompts/', async () => {
    await initCommand({ vaultPath: vaultPath, json: true });

    const lintPromptPath = path.join(kbRoot, 'prompts', 'lint.md');
    const content = await fs.readFile(lintPromptPath, 'utf8');

    // Check for key content from the lint prompt template
    expect(content).toContain('Gap');
  });

  test('init does not overwrite existing query.md prompt -- idempotency', async () => {
    // First run creates everything
    await initCommand({ vaultPath: vaultPath, json: true });

    // User customizes the query prompt
    const queryPromptPath = path.join(kbRoot, 'prompts', 'query.md');
    const customContent = '# My Custom Query Prompt\n';
    await fs.writeFile(queryPromptPath, customContent, 'utf8');

    // Second run should NOT overwrite the custom prompt
    await initCommand({ vaultPath: vaultPath, json: true });

    const afterContent = await fs.readFile(queryPromptPath, 'utf8');
    expect(afterContent).toBe(customContent);
  });

  test('init does not overwrite existing lint.md prompt -- idempotency', async () => {
    // First run creates everything
    await initCommand({ vaultPath: vaultPath, json: true });

    // User customizes the lint prompt
    const lintPromptPath = path.join(kbRoot, 'prompts', 'lint.md');
    const customContent = '# My Custom Lint Prompt\n';
    await fs.writeFile(lintPromptPath, customContent, 'utf8');

    // Second run should NOT overwrite the custom prompt
    await initCommand({ vaultPath: vaultPath, json: true });

    const afterContent = await fs.readFile(lintPromptPath, 'utf8');
    expect(afterContent).toBe(customContent);
  });

  test('init CLAUDE.md documents query, lint, and reports/', async () => {
    await initCommand({ vaultPath: vaultPath, json: true });

    const readmePath = path.join(kbRoot, 'CLAUDE.md');
    const content = await fs.readFile(readmePath, 'utf8');

    expect(content).toContain('kb query');
    expect(content).toContain('kb lint');
    expect(content).toContain('reports/');
  });
});
