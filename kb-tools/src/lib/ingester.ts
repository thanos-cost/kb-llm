/**
 * Core ingestion pipeline -- incremental source integration.
 *
 * This is the "incremental build" counterpart to compiler.ts's "clean build".
 * While compileTopic() processes ALL sources from scratch, ingestTopic()
 * integrates a SINGLE new source into an existing wiki, preserving what's
 * already there.
 *
 * The pipeline follows 16 stages:
 *   Read existing wiki -> Read new source -> Check context ->
 *   Load prompt -> Build vault map -> Construct prompt -> Call LLM ->
 *   Parse output + changelog -> Diff changes -> Validate links ->
 *   Write atomically -> Merge state -> Regenerate index -> Append log ->
 *   Return result
 *
 * Notes are NOT read during ingestion -- they're already synthesized into the
 * wiki pages from the last compile. The wiki is the integration melting pot.
 *
 * The key invariant: existing content is PRESERVED. The LLM is instructed
 * to add and extend, not restructure or rewrite. The >30% change guardrail
 * (from change-detector.ts) catches preservation failures.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaudeRaw } from './llm.js';
import {
  parseFileOutput,
  scanDirectory,
  detectTruncation,
  type ParsedPage,
  type ParsedOutput,
} from './compiler.js';
import { extractWikilinks, validateLinks } from './link-validator.js';
import { generateMasterIndex, type TopicSummary } from './index-generator.js';
import { estimateTokens, checkContextLimits, formatTokenSummary } from './token-counter.js';
import { safeWrite, safeDelete } from './safety.js';
import { stringifyFrontmatter, parseFrontmatter } from './frontmatter.js';
import { readState, writeState } from './state.js';
import { detectChanges, type PageChange } from './change-detector.js';
import { appendLogEntry } from './activity-log.js';
import { type Frontmatter } from '../types/index.js';

import pc from 'picocolors';

/** Options for the ingestion pipeline. */
export interface IngestOptions {
  promptName?: string;
  model?: string;
}

/** Result of an ingestion run. */
export interface IngestResult {
  success: boolean;
  changes: PageChange[];
  pagesUpdated: number;
  pagesCreated: number;
  brokenLinks: number;
  tokenSummary: string;
}

/**
 * Parse the ===CHANGELOG=== section from LLM output into a Map.
 * Each line should be "page-name: description".
 * Returns empty map if section is missing or malformed (graceful degradation).
 */
function parseChangelog(section: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const line of section.trim().split('\n')) {
    const match = line.match(/^([^:]+):\s*(.+)/);
    if (match) {
      entries.set(match[1].trim(), match[2].trim());
    }
  }
  return entries;
}

/**
 * Ingest a single new source into an existing topic wiki.
 *
 * This is the main entry point for incremental ingestion. It reads the
 * existing wiki pages, sends them along with the new source to the LLM
 * with preservation-first instructions, then diffs, validates, writes,
 * updates state, regenerates the index, and logs the operation.
 *
 * @param topic - The topic name (maps to wiki/{topic}/ and raw/{topic}/)
 * @param sourceFile - Absolute path to the new source file being ingested
 * @param vaultPath - Path to the Obsidian vault root
 * @param options - Optional ingestion settings
 * @returns Result with changes, page counts, broken links, and token summary
 */
export async function ingestTopic(
  topic: string,
  sourceFile: string,
  vaultPath: string,
  options?: IngestOptions,
): Promise<IngestResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Stage 1: Resolve vault, verify topic exists ---
  const wikiDir = path.join(kbRoot, topic, 'wiki');
  const rawDir = path.join(kbRoot, topic, 'raw');
  const notesDir = path.join(kbRoot, topic, 'notes');

  // Topic must have either existing wiki pages or raw sources
  let wikiDirExists = true;
  let rawDirExists = true;
  try { await fs.access(wikiDir); } catch { wikiDirExists = false; }
  try { await fs.access(rawDir); } catch { rawDirExists = false; }

  if (!wikiDirExists && !rawDirExists) {
    throw new Error(
      `Topic not found: no wiki pages at ${topic}/wiki/ and no raw sources at ${topic}/raw/`,
    );
  }

  // Determine whether the source is a raw file or a personal note based on
  // its location inside the topic. The citation style and prompt framing
  // differ between the two.
  const absoluteSource = path.resolve(sourceFile);
  let sourceKind: 'raw' | 'note';
  if (absoluteSource.startsWith(path.resolve(rawDir) + path.sep)) {
    sourceKind = 'raw';
  } else if (absoluteSource.startsWith(path.resolve(notesDir) + path.sep)) {
    sourceKind = 'note';
  } else {
    throw new Error(
      `Source file must live inside ${topic}/raw/ or ${topic}/notes/. Got: ${sourceFile}`,
    );
  }

  // --- Stage 2: Read existing wiki pages ---
  const existingPages = new Map<string, { frontmatter: Frontmatter; body: string }>();

  if (wikiDirExists) {
    const entries = await fs.readdir(wikiDir);
    const mdFiles = entries.filter(f => f.endsWith('.md'));

    for (const file of mdFiles) {
      const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
      const parsed = parseFrontmatter(content);
      const filename = file.replace(/\.md$/, '');

      // Skip connections and _topic_index -- they're regenerated
      if (filename === 'connections' || filename.startsWith('_')) continue;

      if (parsed.success) {
        // Strip frontmatter to get body-only content
        const body = content.replace(/^---[\s\S]*?---\n*/, '');
        existingPages.set(filename, { frontmatter: parsed.data, body });
      }
    }
  }

  console.log(`Reading ${existingPages.size} existing wiki pages...`);

  // --- Stage 3: Read the single new source file ---
  const sourceContent = await fs.readFile(sourceFile, 'utf8');
  const sourceRelativePath = `${sourceKind === 'raw' ? 'raw' : 'notes'}/${path.basename(sourceFile)}`;

  console.log(`Ingesting ${sourceKind === 'raw' ? 'source' : 'note'}: ${path.basename(sourceFile)}`);

  // --- Stage 4: Check context limits ---
  // Notes are NOT read during ingestion -- they're already synthesized into the
  // wiki pages from the last compile. Reading them again would be redundant tokens.
  const existingContent = [...existingPages.values()].map(p => p.body).join('\n\n');
  const rawTokens = estimateTokens(existingContent) + estimateTokens(sourceContent);
  const totalInputTokens = rawTokens;
  const contextWarning = checkContextLimits(totalInputTokens, options?.model);
  if (contextWarning) {
    console.log(pc.yellow(contextWarning));
  }

  // --- Stage 6: Load ingestion prompt template ---
  const promptTemplate = await loadPrompt(kbRoot, options?.promptName ?? 'ingest');

  // --- Stage 7: Build vault file map ---
  const vaultFiles = new Set<string>();
  await scanDirectory(kbRoot, kbRoot, vaultFiles);

  // --- Stage 8: Construct full prompt ---
  // Existing pages come FIRST to anchor the LLM on preservation
  let fullPrompt = promptTemplate;
  fullPrompt += `\n\n## Topic\n\n${topic}\n`;

  fullPrompt += '\n## Existing Wiki Pages (PRESERVE THESE)\n\n';
  for (const [filename, page] of existingPages) {
    fullPrompt += `### Page: ${filename}\n\n${page.body}\n\n`;
  }

  // New source SECOND
  if (sourceKind === 'raw') {
    fullPrompt += '\n## New Raw Source to Integrate\n\n';
    fullPrompt += 'Cite this source using the standard raw-source citation format described in the prompt.\n\n';
  } else {
    fullPrompt += '\n## New Personal Note to Integrate\n\n';
    fullPrompt +=
      'This is a personal note from the user, not a published source. ' +
      'Treat it as first-class material with the same weight as a published source, but cite it using the personal-note format: ' +
      `e.g., "(personal note, [[${sourceRelativePath.replace(/\.md$/, '')}|short label]])". ` +
      'Do NOT cite it as a raw source.\n\n';
  }
  fullPrompt += `### File: ${sourceRelativePath}\n\n${sourceContent}\n\n`;

  // Vault files list for link resolution
  fullPrompt += '## Existing Vault Files\n\n';
  for (const file of vaultFiles) {
    fullPrompt += `${file}\n`;
  }

  // --- Stage 9: Call LLM ---
  console.log('Calling LLM for ingestion...');

  const systemPrompt =
    'You are updating an existing knowledge wiki by integrating a new source. ' +
    'PRESERVE existing content structure. ' +
    'Return ONLY modified and new pages -- do NOT return unchanged pages. ' +
    'Your ENTIRE response must be wiki pages in ===FILE=== format followed by ===CHANGELOG===. ' +
    'Start your response IMMEDIATELY with ===FILE=== on the first line.';

  const rawOutput = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

  // Check for truncation
  const truncated = detectTruncation(rawOutput);
  if (truncated) {
    console.log(pc.yellow('  Warning: LLM output appears truncated'));
  }

  // --- Stage 10: Parse output -- split ===CHANGELOG=== before parsing ===FILE=== blocks ---
  const [pagesSection, changelogSection] = rawOutput.split('===CHANGELOG===');

  const output = parseFileOutput(pagesSection);

  if (output.pages.length === 0) {
    const preview = rawOutput.slice(0, 800);
    throw new Error(
      'No wiki pages found in Claude output.\n\n' +
      'Claude responded with:\n' +
      '---\n' + preview + '\n---\n\n' +
      'Expected ===FILE=== separators but found none.',
    );
  }

  const changelogEntries = parseChangelog(changelogSection ?? '');

  console.log(`  Parsed ${output.pages.length} concept pages`);

  // --- Stage 11: Diff old vs. new pages ---
  const oldBodies = new Map<string, string>();
  for (const [filename, page] of existingPages) {
    oldBodies.set(filename, page.body);
  }

  const newPagesForDiff = output.pages.map(p => ({ filename: p.filename, content: p.content }));
  const changes = detectChanges(oldBodies, newPagesForDiff, changelogEntries);

  // --- Stage 12: Validate links ---
  console.log('Validating links...');

  const augmentedFiles = new Set(vaultFiles);

  // Add pages from LLM output with all resolution forms
  for (const page of output.pages) {
    augmentedFiles.add(`${topic}/wiki/${page.filename}`);
    augmentedFiles.add(`wiki/${page.filename}`);
    augmentedFiles.add(page.filename);
  }
  augmentedFiles.add(`${topic}/wiki/connections`);
  augmentedFiles.add('wiki/connections');
  augmentedFiles.add('connections');

  // Add ALL existing wiki pages on disk (not just the ones the LLM returned).
  // The LLM may reference pages it didn't modify using bare wikilinks like
  // [[king-archetype]], but the vault scan only stores full relative paths
  // like "personal-development-jung/wiki/king-archetype". Adding bare names
  // here bridges that gap.
  if (wikiDirExists) {
    const diskPages = await fs.readdir(wikiDir);
    for (const file of diskPages) {
      if (!file.endsWith('.md')) continue;
      const name = file.replace(/\.md$/, '');
      augmentedFiles.add(name);
      augmentedFiles.add(`wiki/${name}`);
    }
  }

  // Add ALL raw source files with topic-relative paths.
  // The LLM generates citations like [[raw/filename.pdf|...]] but the vault
  // scan stores them as "topic/raw/filename" — add the shorter form too.
  if (rawDirExists) {
    const rawFiles = await fs.readdir(rawDir, { recursive: true });
    for (const file of rawFiles) {
      const f = file as string;
      augmentedFiles.add(`raw/${f}`);
      augmentedFiles.add(`raw/${f.replace(/\.[^.]+$/, '')}`);
    }
  }

  // Same for notes — when ingesting a personal note, the LLM generates
  // citations like [[notes/2026-04-27|My Reflection]] which need to resolve.
  let notesDirExists = true;
  try { await fs.access(notesDir); } catch { notesDirExists = false; }
  if (notesDirExists) {
    const noteFiles = await fs.readdir(notesDir, { recursive: true });
    for (const file of noteFiles) {
      const f = file as string;
      augmentedFiles.add(`notes/${f}`);
      augmentedFiles.add(`notes/${f.replace(/\.[^.]+$/, '')}`);
    }
  }

  const allContent = [
    ...output.pages.map(p => p.content),
    output.connections?.content ?? '',
    output.topicIndex?.content ?? '',
  ].join('\n\n');

  const allLinks = extractWikilinks(allContent);
  const validation = validateLinks(allLinks, augmentedFiles, kbRoot);
  const brokenCount = validation.brokenLinks.length;

  if (brokenCount > 0) {
    console.log(pc.yellow(`${brokenCount} broken links found (writing pages anyway)`));
    for (const link of validation.brokenLinks) {
      console.log(pc.yellow(`  ${link.raw}: ${link.reason}`));
    }
  }

  // --- Stage 13: Write pages atomically ---
  console.log(`Writing ${output.pages.length} wiki pages...`);

  await fs.mkdir(wikiDir, { recursive: true });

  const today = new Date().toISOString().split('T')[0];

  // Collect all raw sources for connections/index frontmatter.
  // Include sources from existing pages on disk (not just LLM output),
  // since the LLM now only returns modified/new pages.
  const allRawSources = new Set<string>();
  for (const [, page] of existingPages) {
    for (const src of page.frontmatter.raw_sources) {
      allRawSources.add(src.replace(/^\[\[/, '').replace(/\]\]$/, ''));
    }
  }
  for (const page of output.pages) {
    for (const src of page.raw_sources) {
      allRawSources.add(src);
    }
  }

  // Prepare all files before writing (collect first, then write for atomicity)
  const filesToWrite: Array<{ path: string; content: string }> = [];

  for (const page of output.pages) {
    const frontmatter: Frontmatter = {
      source: 'agent',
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
  if (output.connections) {
    const connectionsFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: [...allRawSources],
      concepts: ['connections'],
    };
    filesToWrite.push({
      path: path.join(wikiDir, 'connections.md'),
      content: stringifyFrontmatter(connectionsFm, output.connections.content),
    });
  }

  // topic index
  if (output.topicIndex) {
    const indexFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: [...allRawSources],
      concepts: output.pages.flatMap(p => p.concepts),
    };
    filesToWrite.push({
      path: path.join(kbRoot, topic, 'index.md'),
      content: stringifyFrontmatter(indexFm, output.topicIndex.content),
    });
  }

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
        // Best effort
      }
    }
    throw err;
  }

  // --- Stage 14: Update compile state -- MERGE, not replace ---
  const statePath = path.join(kbRoot, '.compile-state.json');
  const state = await readState(statePath);

  if (!state.topics[topic]) {
    state.topics[topic] = { sources: {}, prompt_hash: {} };
  }

  // Add ONLY the new source -- preserve existing source hashes
  const hash = createHash('sha256').update(sourceContent).digest('hex');
  state.topics[topic].sources[sourceRelativePath] = {
    hash,
    compiled_at: new Date().toISOString(),
    contributed_to: output.pages.map(p => p.filename),
  };

  const promptHash = createHash('sha256').update(promptTemplate).digest('hex');
  state.topics[topic].prompt_hash[options?.promptName ?? 'ingest'] = promptHash;
  state.last_compile = new Date().toISOString();

  await writeState(statePath, state);

  // --- Stage 15: Regenerate master index ---
  const kbEntries = await fs.readdir(kbRoot, { withFileTypes: true });
  const topicSummaries: TopicSummary[] = [];

  for (const entry of kbEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'prompts' || entry.name === 'reports') continue;

    try {
      await fs.access(path.join(kbRoot, entry.name, 'wiki'));
    } catch {
      continue;
    }

    const topicName = entry.name;
    let conceptCount = 0;
    let sourceCount = 0;
    let lastCompiled = today;

    try {
      const topicIndexContent = await fs.readFile(path.join(kbRoot, topicName, 'index.md'), 'utf8');
      const parsed = parseFrontmatter(topicIndexContent);
      if (parsed.success) {
        conceptCount = parsed.data.concepts.length;
        sourceCount = parsed.data.raw_sources.length;
        lastCompiled = parsed.data.compiled;
      }
    } catch { /* no index.md yet */ }

    let noteCount = 0;
    try {
      const notesDir = path.join(kbRoot, topicName, 'notes');
      const noteEntries = await fs.readdir(notesDir);
      noteCount = noteEntries.filter(f => f.endsWith('.md')).length;
    } catch { /* no notes */ }

    topicSummaries.push({
      name: topicName,
      conceptCount,
      sourceCount,
      noteCount,
      lastCompiled,
      indexPath: `${topicName}/index`,
    });
  }

  const masterIndexContent = generateMasterIndex(topicSummaries);
  await safeWrite(
    path.join(kbRoot, 'index.md'),
    masterIndexContent,
    vaultPath,
  );

  // --- Stage 16: Append to log.md ---
  const updatedPages = changes.filter(c => !c.isNew);
  const createdPages = changes.filter(c => c.isNew);
  let summary = '';
  if (updatedPages.length > 0) {
    summary += `Updated: ${updatedPages.map(c => c.filename + '.md').join(', ')}`;
  }
  if (createdPages.length > 0) {
    if (summary) summary += ', ';
    summary += `created: ${createdPages.map(c => c.filename + '.md').join(', ')}`;
  }
  if (!summary) summary = 'No changes';

  await appendLogEntry(kbRoot, {
    operation: 'ingest',
    topic,
    source: path.basename(sourceFile),
    summary,
  });

  // --- Stage 17: Return IngestResult ---
  const wikiContent = filesToWrite.map(f => f.content).join('\n\n');
  const wikiTokens = estimateTokens(wikiContent);
  const indexTokens = estimateTokens(masterIndexContent);
  const tokenSummary = formatTokenSummary(rawTokens, wikiTokens, indexTokens);

  console.log(tokenSummary);

  return {
    success: true,
    changes,
    pagesUpdated: updatedPages.length,
    pagesCreated: createdPages.length,
    brokenLinks: brokenCount,
    tokenSummary,
  };
}
