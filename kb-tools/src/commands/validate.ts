/**
 * `kb validate` command -- checks frontmatter across all wiki pages.
 *
 * Scans every .md file in the wiki/ directory and validates its YAML
 * frontmatter against the Zod FrontmatterSchema. Reports which files
 * are valid and which have errors, with specific field-level messages.
 *
 * Exit codes:
 *   0 -- all files valid (or no files found)
 *   1 -- one or more files have invalid frontmatter
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../lib/config.js';
import { resolveKbRoot } from '../lib/vault.js';
import { parseFrontmatter } from '../lib/frontmatter.js';

interface ValidationResult {
  valid: string[];
  invalid: Array<{
    file: string;
    errors: Array<{ field: string; message: string }>;
  }>;
}

/**
 * Recursively collect all .md files from a directory.
 * Uses fs.readdir with recursive option (Node.js 20+).
 */
async function collectMarkdownFiles(dir: string): Promise<string[]> {
  try {
    await fs.access(dir);
  } catch {
    return [];
  }

  const files: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true, recursive: true });

  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      // entry.parentPath is the directory containing this entry (Node.js 20+)
      const fullPath = path.join(entry.parentPath ?? dir, entry.name);
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * The validate command handler. Called by Commander with parsed options.
 */
export async function validateCommand(options: { json?: boolean }): Promise<void> {
  const cwd = process.cwd();

  // Load config to find the vault path
  let config;
  try {
    config = await loadConfig(cwd);
  } catch (err) {
    if (err instanceof Error) {
      console.error(err.message);
    }
    process.exit(1);
  }

  const kbRoot = resolveKbRoot(config.vault_path);

  // In the topic-first layout, wiki pages live in <topic>/wiki/ directories.
  // Scan all topic folders for wiki/ subdirectories.
  const kbEntries = await fs.readdir(kbRoot, { withFileTypes: true });
  const allWikiFiles: string[] = [];

  for (const entry of kbEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'prompts' || entry.name === 'reports') continue;
    const topicWikiDir = path.join(kbRoot, entry.name, 'wiki');
    const topicFiles = await collectMarkdownFiles(topicWikiDir);
    allWikiFiles.push(...topicFiles);
  }

  const files = allWikiFiles;

  const result: ValidationResult = {
    valid: [],
    invalid: [],
  };

  // Validate each file's frontmatter
  for (const filePath of files) {
    const content = await fs.readFile(filePath, 'utf8');
    const parsed = parseFrontmatter(content);

    // Use relative path from kb root for cleaner output
    const relativePath = path.relative(kbRoot, filePath);

    if (parsed.success) {
      result.valid.push(relativePath);
    } else {
      const errors = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      result.invalid.push({ file: relativePath, errors });
    }
  }

  // Output results
  const total = result.valid.length + result.invalid.length;

  if (options.json) {
    console.log(JSON.stringify({
      total,
      valid: result.valid.length,
      invalid: result.invalid.length,
      files: result,
    }, null, 2));
  } else {
    console.log(`Validated ${total} files: ${result.valid.length} valid, ${result.invalid.length} invalid`);

    if (result.invalid.length > 0) {
      console.log('');
      for (const entry of result.invalid) {
        console.log(`  ${entry.file}:`);
        for (const err of entry.errors) {
          console.log(`    - ${err.field}: ${err.message}`);
        }
      }
    }
  }

  // Exit with error code if any invalid files found
  if (result.invalid.length > 0) {
    process.exit(1);
  }
}
