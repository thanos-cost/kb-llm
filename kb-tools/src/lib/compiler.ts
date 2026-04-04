/**
 * Core compilation pipeline orchestrator.
 *
 * This is the heart of the system -- the 12-stage pipeline that transforms
 * raw source files into structured, interlinked wiki pages. Think of it like
 * a build tool (like `tsc` or `vite build`) but for knowledge:
 *
 *   Raw sources -> LLM compilation -> Link validation -> Atomic write -> Index update
 *
 * The pipeline enforces a critical invariant: either ALL pages are written
 * successfully, or NONE are (atomic rollback). This prevents the wiki from
 * ending up in an inconsistent state if something fails mid-write.
 *
 * Each stage depends on the previous one, so failures abort the entire
 * pipeline early with a descriptive error.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import pc from 'picocolors';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaude, parseStructuredOutput } from './llm.js';
import { extractWikilinks, validateLinks } from './link-validator.js';
import { generateMasterIndex, type TopicSummary } from './index-generator.js';
import { estimateTokens, checkContextLimits, formatTokenSummary } from './token-counter.js';
import { safeWrite, safeDelete } from './safety.js';
import { stringifyFrontmatter, parseFrontmatter } from './frontmatter.js';
import { readState, writeState } from './state.js';
import { CompileOutputSchema, type Frontmatter } from '../types/index.js';

/**
 * Options for the compilation pipeline.
 *
 * - promptName: Which prompt template to use (defaults to 'compile-reference').
 *   This lets users create custom prompts for different compilation styles.
 */
export interface CompileOptions {
  promptName?: string;
}

/**
 * Result of a compilation run.
 *
 * - success: Whether all stages completed without fatal errors
 * - pagesWritten: How many wiki pages were created
 * - brokenLinks: How many wikilinks couldn't be resolved (0 is ideal)
 * - tokenSummary: Human-readable token count breakdown
 */
export interface CompileResult {
  success: boolean;
  pagesWritten: number;
  brokenLinks: number;
  tokenSummary: string;
}

/** Internal representation of a raw source file. */
interface RawSource {
  relativePath: string;
  content: string;
}

/**
 * Compile a topic's raw sources into wiki pages.
 *
 * This is the main entry point for the compilation pipeline. It runs all 12
 * stages in sequence:
 *
 * 1. Read raw sources from raw/{topic}/
 * 2. Check context limits (warn if too many tokens)
 * 3. Load the prompt template
 * 4. Build vault file map (for link validation)
 * 5. Construct the full prompt
 * 6. Call the LLM
 * 7. Validate all wikilinks
 * 8. Retry if broken links found
 * 9. Write all pages atomically
 * 10. Update compile state
 * 11. Regenerate master index
 * 12. Show token summary
 *
 * @param topic - The topic name (maps to raw/{topic}/ directory)
 * @param vaultPath - Path to the Obsidian vault root
 * @param options - Optional compilation settings
 * @returns Result with page count, broken link count, and token summary
 */
export async function compileTopic(
  topic: string,
  vaultPath: string,
  options?: CompileOptions,
): Promise<CompileResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Stage 1: Read raw sources ---
  const rawDir = path.join(kbRoot, 'raw', topic);

  let rawDirExists = true;
  try {
    await fs.access(rawDir);
  } catch {
    rawDirExists = false;
  }
  if (!rawDirExists) {
    throw new Error(`Topic not found: no raw sources at raw/${topic}/`);
  }

  const allEntries = await fs.readdir(rawDir, { recursive: true });
  const mdFiles = allEntries.filter(
    (entry) => typeof entry === 'string' && entry.endsWith('.md'),
  );

  if (mdFiles.length === 0) {
    throw new Error(`No markdown files found in raw/${topic}/`);
  }

  const sources: RawSource[] = [];
  for (const file of mdFiles) {
    const filePath = path.join(rawDir, file as string);
    const content = await fs.readFile(filePath, 'utf8');
    sources.push({ relativePath: `raw/${topic}/${file}`, content });
  }

  console.log(`Reading ${sources.length} raw sources...`);

  // --- Stage 2: Check context limits ---
  const rawContent = sources.map((s) => s.content).join('\n\n');
  const rawTokens = estimateTokens(rawContent);
  const contextWarning = checkContextLimits(rawTokens);
  if (contextWarning) {
    console.log(pc.yellow(contextWarning));
  }

  // --- Stage 3: Load prompt template ---
  const promptTemplate = await loadPrompt(
    kbRoot,
    options?.promptName ?? 'compile-reference',
  );

  // --- Stage 4: Build vault file map ---
  // Recursively scan the kbRoot to find all existing files.
  // This set is used for link validation and included in the prompt
  // so the LLM knows what it can link to.
  const vaultFiles = new Set<string>();
  await scanDirectory(kbRoot, kbRoot, vaultFiles);

  // --- Stage 5: Construct the full prompt ---
  let fullPrompt = promptTemplate;
  fullPrompt += `\n\n## Topic\n\n${topic}\n`;
  fullPrompt += '\n## Raw Sources\n\n';
  for (const source of sources) {
    fullPrompt += `### File: ${source.relativePath}\n\n${source.content}\n\n`;
  }
  fullPrompt += '## Existing Vault Files\n\n';
  for (const file of vaultFiles) {
    fullPrompt += `${file}\n`;
  }

  // --- Stage 6: Call LLM ---
  console.log('Compiling...');

  const jsonSchema = {
    type: 'object' as const,
    properties: {
      pages: {
        type: 'array' as const,
        items: {
          type: 'object' as const,
          properties: {
            filename: {
              type: 'string' as const,
              description: 'Kebab-case filename without .md extension',
            },
            concepts: { type: 'array' as const, items: { type: 'string' as const } },
            raw_sources: { type: 'array' as const, items: { type: 'string' as const } },
            content: {
              type: 'string' as const,
              description:
                'Full markdown content of the wiki page (no frontmatter)',
            },
          },
          required: ['filename', 'concepts', 'raw_sources', 'content'],
        },
      },
      connections: {
        type: 'object' as const,
        properties: {
          content: {
            type: 'string' as const,
            description: 'Full markdown content of connections.md',
          },
        },
        required: ['content'],
      },
      topic_index: {
        type: 'object' as const,
        properties: {
          content: {
            type: 'string' as const,
            description: 'Full markdown content of the topic index',
          },
        },
        required: ['content'],
      },
    },
    required: ['pages', 'connections', 'topic_index'],
  };

  const claudeResult = await callClaude(fullPrompt, jsonSchema);
  let output = parseStructuredOutput(claudeResult, CompileOutputSchema);

  // --- Stage 7: Validate links ---
  console.log('Validating links...');

  // Add new pages being created to the file set so links resolve.
  // We add both the full path (for cross-topic links) and bare filename
  // (for within-topic links). Obsidian resolves bare [[name]] links by
  // searching the vault, so both forms need to be in the set.
  const augmentedFiles = new Set(vaultFiles);
  for (const page of output.pages) {
    augmentedFiles.add(`wiki/${topic}/reference/${page.filename}`);
    augmentedFiles.add(page.filename); // bare name for within-topic resolution
  }
  // Also add connections.md
  augmentedFiles.add(`wiki/${topic}/reference/connections`);
  augmentedFiles.add('connections');

  const allContent = [
    ...output.pages.map((p) => p.content),
    output.connections.content,
    output.topic_index.content,
  ].join('\n\n');

  const allLinks = extractWikilinks(allContent);
  let validation = validateLinks(allLinks, augmentedFiles, kbRoot);
  let brokenCount = validation.brokenLinks.length;

  // --- Stage 8: Retry if broken links ---
  if (brokenCount > 0) {
    console.log(`Fixing ${brokenCount} broken links...`);

    const correctionPrompt =
      fullPrompt +
      '\n\n## Link Corrections\n\nThe following links are broken and must be fixed:\n\n' +
      validation.brokenLinks
        .map((link) => `- ${link.raw}: ${link.reason}`)
        .join('\n') +
      '\n\nPlease regenerate all output with corrected links. Only link to files from the vault file list above, or to pages you are creating.';

    const retryResult = await callClaude(correctionPrompt, jsonSchema);
    output = parseStructuredOutput(retryResult, CompileOutputSchema);

    // Re-build augmented file set for the new output (same pattern as above)
    const retryFiles = new Set(vaultFiles);
    for (const page of output.pages) {
      retryFiles.add(`wiki/${topic}/reference/${page.filename}`);
      retryFiles.add(page.filename);
    }
    retryFiles.add(`wiki/${topic}/reference/connections`);
    retryFiles.add('connections');

    const retryContent = [
      ...output.pages.map((p) => p.content),
      output.connections.content,
      output.topic_index.content,
    ].join('\n\n');

    const retryLinks = extractWikilinks(retryContent);
    validation = validateLinks(retryLinks, retryFiles, kbRoot);
    brokenCount = validation.brokenLinks.length;

    if (brokenCount > 0) {
      console.log(
        pc.yellow(
          `${brokenCount} broken links remain after retry (writing pages anyway)`,
        ),
      );
      for (const link of validation.brokenLinks) {
        console.log(pc.yellow(`  ${link.raw}: ${link.reason}`));
      }
    }
  }

  // --- Stage 9: Write all pages atomically ---
  console.log(`Writing ${output.pages.length} wiki pages...`);

  const wikiDir = path.join(kbRoot, 'wiki', topic, 'reference');
  await fs.mkdir(wikiDir, { recursive: true });
  await fs.mkdir(path.join(kbRoot, 'index'), { recursive: true });

  const today = new Date().toISOString().split('T')[0];
  const allRawSources = sources.map((s) => s.relativePath);

  // Prepare all files before writing (collect first, then write for atomicity)
  const filesToWrite: Array<{ path: string; content: string }> = [];

  for (const page of output.pages) {
    const frontmatter: Frontmatter = {
      source: 'agent',
      view: 'reference',
      compiled: today,
      raw_sources: page.raw_sources,
      concepts: page.concepts,
    };
    filesToWrite.push({
      path: path.join(wikiDir, `${page.filename}.md`),
      content: stringifyFrontmatter(frontmatter, page.content),
    });
  }

  // connections.md
  const connectionsFm: Frontmatter = {
    source: 'agent',
    view: 'reference',
    compiled: today,
    raw_sources: allRawSources,
    concepts: ['connections'],
  };
  filesToWrite.push({
    path: path.join(wikiDir, 'connections.md'),
    content: stringifyFrontmatter(connectionsFm, output.connections.content),
  });

  // topic index
  const indexFm: Frontmatter = {
    source: 'agent',
    view: 'reference',
    compiled: today,
    raw_sources: allRawSources,
    concepts: output.pages.flatMap((p) => p.concepts),
  };
  filesToWrite.push({
    path: path.join(kbRoot, 'index', `${topic}-index.md`),
    content: stringifyFrontmatter(indexFm, output.topic_index.content),
  });

  // Write all files with atomic rollback on failure
  const written: string[] = [];
  try {
    for (const file of filesToWrite) {
      await safeWrite(file.path, file.content, vaultPath);
      written.push(file.path);
    }
  } catch (err) {
    // Rollback: delete all files written so far
    for (const writtenPath of written) {
      try {
        await safeDelete(writtenPath, vaultPath);
      } catch {
        // Best effort -- some files may not have been written
      }
    }
    throw err;
  }

  // --- Stage 10: Update compile state ---
  const statePath = path.join(kbRoot, '.compile-state.json');
  const state = await readState(statePath);

  // Build the topic state entry with source hashes
  const sourcesRecord: Record<
    string,
    { hash: string; compiled_at: string; contributed_to: string[] }
  > = {};
  for (const source of sources) {
    const hash = createHash('sha256').update(source.content).digest('hex');
    sourcesRecord[source.relativePath] = {
      hash,
      compiled_at: new Date().toISOString(),
      contributed_to: output.pages.map((p) => p.filename),
    };
  }

  const promptHash = createHash('sha256')
    .update(promptTemplate)
    .digest('hex');

  state.topics[topic] = {
    sources: sourcesRecord,
    prompt_hash: { [options?.promptName ?? 'compile-reference']: promptHash },
  };
  state.last_compile = new Date().toISOString();

  await writeState(statePath, state);

  // --- Stage 11: Regenerate master index ---
  const indexDir = path.join(kbRoot, 'index');
  const indexEntries = await fs.readdir(indexDir);
  const topicIndexFiles = indexEntries.filter(
    (f) => f.endsWith('-index.md') && f !== 'master-index.md',
  );

  const topicSummaries: TopicSummary[] = [];
  for (const indexFile of topicIndexFiles) {
    const topicName = indexFile.replace(/-index\.md$/, '');
    const indexContent = await fs.readFile(
      path.join(indexDir, indexFile),
      'utf8',
    );
    const parsed = parseFrontmatter(indexContent);

    let conceptCount = 0;
    let sourceCount = 0;
    let lastCompiled = today;

    if (parsed.success) {
      conceptCount = parsed.data.concepts.length;
      sourceCount = parsed.data.raw_sources.length;
      lastCompiled = parsed.data.compiled;
    }

    topicSummaries.push({
      name: topicName,
      conceptCount,
      sourceCount,
      lastCompiled,
      indexPath: `index/${indexFile.replace(/\.md$/, '')}`,
    });
  }

  const masterIndexContent = generateMasterIndex(topicSummaries);
  await safeWrite(
    path.join(indexDir, 'master-index.md'),
    masterIndexContent,
    vaultPath,
  );

  // --- Stage 12: Show token summary ---
  const wikiContent = filesToWrite.map((f) => f.content).join('\n\n');
  const wikiTokens = estimateTokens(wikiContent);
  const indexTokens = estimateTokens(masterIndexContent);
  const tokenSummary = formatTokenSummary(rawTokens, wikiTokens, indexTokens);

  console.log(tokenSummary);

  return {
    success: true,
    pagesWritten: output.pages.length,
    brokenLinks: brokenCount,
    tokenSummary,
  };
}

/**
 * Recursively scan a directory and add all file paths to the set.
 * Paths are stored relative to baseDir, without .md extension.
 */
async function scanDirectory(
  dir: string,
  baseDir: string,
  fileSet: Set<string>,
): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      // Skip hidden directories (like .obsidian)
      if (entry.name.startsWith('.')) continue;
      await scanDirectory(fullPath, baseDir, fileSet);
    } else if (entry.isFile()) {
      const relativePath = path.relative(baseDir, fullPath);
      // Store without .md extension for link resolution
      const normalized = relativePath.endsWith('.md')
        ? relativePath.slice(0, -3)
        : relativePath;
      fileSet.add(normalized);
    }
  }
}
