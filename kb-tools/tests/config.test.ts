/**
 * Config and vault module tests.
 *
 * Tests cover:
 * - Config file round-trip (save then load)
 * - User-friendly error when config is missing
 * - Error handling for invalid JSON and invalid schema
 * - Vault structure creation (all 5 directories)
 * - Vault creation idempotency
 * - resolveKbRoot path resolution
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import { loadConfig, saveConfig, configExists, CONFIG_FILENAME } from '../src/lib/config.js';
import { createVaultStructure, resolveKbRoot, KB_DIRS } from '../src/lib/vault.js';

// Each test gets a fresh temp directory
let tmpDir: string;

beforeEach(async () => {
  tmpDir = path.join(os.tmpdir(), `kb-config-test-${crypto.randomUUID()}`);
  await fs.mkdir(tmpDir, { recursive: true });
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('saveConfig', () => {
  it('writes a valid config file with vault_path', async () => {
    const config = { vault_path: '/Users/test/my-vault' };
    await saveConfig(config, tmpDir);

    const configPath = path.join(tmpDir, CONFIG_FILENAME);
    const raw = await fs.readFile(configPath, 'utf8');
    const parsed = JSON.parse(raw);

    expect(parsed.vault_path).toBe('/Users/test/my-vault');
  });
});

describe('loadConfig', () => {
  it('reads a valid config file and returns Config object', async () => {
    // Save first, then load
    const original = { vault_path: '/Users/test/my-vault' };
    await saveConfig(original, tmpDir);

    const loaded = await loadConfig(tmpDir);
    expect(loaded.vault_path).toBe('/Users/test/my-vault');
  });

  it('throws descriptive error when config file does not exist', async () => {
    await expect(loadConfig(tmpDir)).rejects.toThrow(/kb init/i);
  });

  it('throws when config file contains invalid JSON', async () => {
    const configPath = path.join(tmpDir, CONFIG_FILENAME);
    await fs.writeFile(configPath, '{ not valid json !!!');

    await expect(loadConfig(tmpDir)).rejects.toThrow();
  });

  it('throws when config file has empty vault_path', async () => {
    const configPath = path.join(tmpDir, CONFIG_FILENAME);
    await fs.writeFile(configPath, JSON.stringify({ vault_path: '' }));

    await expect(loadConfig(tmpDir)).rejects.toThrow();
  });
});

describe('configExists', () => {
  it('returns false when config file does not exist', async () => {
    const exists = await configExists(tmpDir);
    expect(exists).toBe(false);
  });

  it('returns true when config file exists', async () => {
    await saveConfig({ vault_path: '/test' }, tmpDir);
    const exists = await configExists(tmpDir);
    expect(exists).toBe(true);
  });
});

describe('createVaultStructure', () => {
  it('creates all 5 directories under kb/', async () => {
    await createVaultStructure(tmpDir);

    for (const dir of KB_DIRS) {
      const dirPath = path.join(tmpDir, 'kb', dir);
      const stat = await fs.stat(dirPath);
      expect(stat.isDirectory(), `${dir}/ should be a directory`).toBe(true);
    }
  });

  it('is idempotent -- running twice does not error', async () => {
    await createVaultStructure(tmpDir);
    await expect(createVaultStructure(tmpDir)).resolves.not.toThrow();
  });
});

describe('resolveKbRoot', () => {
  it('returns the correct kb/ path from vault_path', () => {
    const result = resolveKbRoot('/Users/test/my-vault');
    expect(result).toBe(path.join('/Users/test/my-vault', 'kb'));
  });
});
