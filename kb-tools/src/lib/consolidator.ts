/**
 * Core consolidation pipeline -- merge multiple wiki pages into one.
 *
 * Takes N wiki pages within a topic that cover overlapping concepts and
 * merges them into a single comprehensive page. All unique content is
 * preserved; only truly redundant passages are deduplicated.
 *
 * After the LLM produces the merged page, the pipeline mechanically
 * rewrites all wikilinks across the ENTIRE vault (not just the topic)
 * so that references to the old page names point to the new merged page.
 * Heading anchors on rewritten links are stripped (Option A) since the
 * merged page may reorganize headings.
 *
 * Pipeline stages:
 *   1. Validate inputs (topic exists, all pages exist)
 *   2. Read source pages to merge
 *   3. Read all other wiki pages (for link rewriting context)
 *   4. Check context limits
 *   5. Load prompt template
 *   6. Build full prompt
 *   7. Call LLM -- returns ONE merged page
 *   8. Parse output
 *   9. Content-loss sanity check (warn if merged is much shorter)
 *  10. Rewrite links across entire vault
 *  11. Validate links
 *  12. Delete old pages + write new/updated pages atomically
 *  13. Update compile state
 *  14. Regenerate index + log
 */

import fs from 'node:fs/promises';
import path from 'node:path';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaudeRaw } from './llm.js';
import {
  parseFileOutput,
  scanDirectory,
  detectTruncation,
} from './compiler.js';
import { extractWikilinks, validateLinks } from './link-validator.js';
import { generateMasterIndex, type TopicSummary } from './index-generator.js';
import { estimateTokens, checkContextLimits, formatTokenSummary } from './token-counter.js';
import { safeWrite, safeDelete } from './safety.js';
import { stringifyFrontmatter, parseFrontmatter } from './frontmatter.js';
import { readState, writeState } from './state.js';
import { appendLogEntry } from './activity-log.js';
import { type Frontmatter } from '../types/index.js';

import pc from 'picocolors';

/** Options for the consolidation pipeline. */
export interface ConsolidateOptions {
  promptName?: string;
  model?: string;
  /** Name for the merged page. Defaults to the first page in the list. */
  name?: string;
}

/** Result of a consolidation run. */
export interface ConsolidateResult {
  success: boolean;
  mergedPage: string;
  pagesRemoved: string[];
  linksRewritten: number;
  brokenLinks: number;
  contentWarning: boolean;
  tokenSummary: string;
}

/**
 * Rewrite wikilinks in a markdown string, replacing references to old page
 * names with the new merged page name.
 *
 * Handles all wikilink forms:
 *   [[old-name]]              -> [[new-name]]
 *   [[old-name|Display]]      -> [[new-name|Display]]
 *   [[old-name#heading]]      -> [[new-name]]          (anchor stripped)
 *   [[old-name#heading|Disp]] -> [[new-name|Disp]]     (anchor stripped)
 *   [[wiki/old-name]]         -> [[wiki/new-name]]
 *   [[../topic/wiki/old-name]]-> [[../topic/wiki/new-name]]
 *
 * Returns { content, count } where count is the number of links rewritten.
 */
export function rewriteLinks(
  content: string,
  oldNames: Set<string>,
  newName: string,
): { content: string; count: number } {
  let count = 0;

  // Build a set of all path forms we need to match.
  // For each old name, we also match wiki/old-name and any ../topic/wiki/old-name form.
  const oldForms = new Set<string>();
  for (const name of oldNames) {
    oldForms.add(name);
    oldForms.add(`wiki/${name}`);
  }

  const result = content.replace(/\[\[([^\]]+?)\]\]/g, (match, inner: string) => {
    // Parse the wikilink: target[#heading][|display]
    let targetAndHeading: string;
    let display: string | undefined;

    const pipeIndex = inner.indexOf('|');
    if (pipeIndex !== -1) {
      targetAndHeading = inner.slice(0, pipeIndex);
      display = inner.slice(pipeIndex + 1);
    } else {
      targetAndHeading = inner;
    }

    // Strip heading anchor for comparison
    const hashIndex = targetAndHeading.indexOf('#');
    const target = hashIndex !== -1 ? targetAndHeading.slice(0, hashIndex) : targetAndHeading;

    // Check if this target matches any old page name (bare or with path prefix)
    if (!oldForms.has(target)) {
      // Also check cross-topic form: ../anything/wiki/old-name
      const lastSlash = target.lastIndexOf('/');
      const baseName = lastSlash !== -1 ? target.slice(lastSlash + 1) : target;
      if (!oldNames.has(baseName) || !target.includes('/wiki/')) {
        return match; // Not a link to an old page
      }
    }

    count++;

    // Rebuild the link with the new name, preserving path prefix if present.
    // Anchor is STRIPPED (Option A) since merged page may reorganize headings.
    let newTarget: string;
    const slashIndex = target.lastIndexOf('/');
    if (slashIndex !== -1) {
      // Preserve the path prefix (e.g., wiki/ or ../topic/wiki/)
      newTarget = target.slice(0, slashIndex + 1) + newName;
    } else {
      newTarget = newName;
    }

    if (display !== undefined) {
      return `[[${newTarget}|${display}]]`;
    }
    return `[[${newTarget}]]`;
  });

  return { content: result, count };
}

/**
 * Consolidate multiple wiki pages into a single merged page.
 *
 * @param topic - The topic containing the pages
 * @param pageNames - Array of page filenames (without .md) to merge
 * @param vaultPath - Path to the Obsidian vault root
 * @param options - Optional consolidation settings
 */
export async function consolidateTopic(
  topic: string,
  pageNames: string[],
  vaultPath: string,
  options?: ConsolidateOptions,
): Promise<ConsolidateResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Stage 1: Validate inputs ---
  if (pageNames.length < 2) {
    throw new Error('Consolidation requires at least 2 pages to merge.');
  }

  const wikiDir = path.join(kbRoot, topic, 'wiki');
  try {
    await fs.access(wikiDir);
  } catch {
    throw new Error(`Topic wiki not found: ${topic}/wiki/`);
  }

  const targetName = options?.name ?? pageNames[0];

  // Check that all named pages exist
  const missingPages: string[] = [];
  for (const name of pageNames) {
    const pagePath = path.join(wikiDir, `${name}.md`);
    try {
      await fs.access(pagePath);
    } catch {
      missingPages.push(name);
    }
  }
  if (missingPages.length > 0) {
    throw new Error(`Pages not found in ${topic}/wiki/: ${missingPages.join(', ')}`);
  }

  // Check for name collision: if targetName doesn't match any source page, ensure it
  // doesn't collide with another existing page
  if (!pageNames.includes(targetName)) {
    const targetPath = path.join(wikiDir, `${targetName}.md`);
    try {
      await fs.access(targetPath);
      throw new Error(
        `Target name "${targetName}" already exists as a different page. ` +
        'Choose a different --name or include it in the pages to merge.',
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('already exists')) throw err;
      // File doesn't exist -- that's what we want
    }
  }

  console.log(`Consolidating ${pageNames.length} pages into "${targetName}"...`);

  // --- Stage 2: Read source pages to merge ---
  const sourcePages = new Map<string, { frontmatter: Frontmatter; body: string }>();

  for (const name of pageNames) {
    const content = await fs.readFile(path.join(wikiDir, `${name}.md`), 'utf8');
    const parsed = parseFrontmatter(content);
    if (parsed.success) {
      const body = content.replace(/^---[\s\S]*?---\n*/, '');
      sourcePages.set(name, { frontmatter: parsed.data, body });
    } else {
      throw new Error(`Failed to parse frontmatter for ${name}.md`);
    }
  }

  // --- Stage 3: Read all OTHER wiki pages in topic (for link context) ---
  const otherPages = new Map<string, string>();
  const entries = await fs.readdir(wikiDir);
  const pageNameSet = new Set(pageNames);

  for (const file of entries) {
    if (!file.endsWith('.md')) continue;
    const name = file.replace(/\.md$/, '');
    if (pageNameSet.has(name)) continue; // Skip source pages
    if (name === 'connections' || name.startsWith('_')) continue;
    const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
    otherPages.set(name, content);
  }

  // --- Stage 4: Check context limits ---
  const allSourceContent = [...sourcePages.values()].map(p => p.body).join('\n\n');
  const rawTokens = estimateTokens(allSourceContent);
  const contextWarning = checkContextLimits(rawTokens, options?.model);
  if (contextWarning) {
    console.log(pc.yellow(contextWarning));
  }

  // --- Stage 5: Load prompt template ---
  const promptTemplate = await loadPrompt(kbRoot, options?.promptName ?? 'consolidate');

  // --- Stage 6: Build vault file map ---
  const vaultFiles = new Set<string>();
  await scanDirectory(kbRoot, kbRoot, vaultFiles);

  // --- Stage 7: Construct full prompt ---
  let fullPrompt = promptTemplate;
  fullPrompt += `\n\n## Topic\n\n${topic}\n`;
  fullPrompt += `\n## Target Page Name\n\n${targetName}\n`;

  fullPrompt += '\n## Pages to Merge\n\n';
  for (const [filename, page] of sourcePages) {
    fullPrompt += `### Page: ${filename}\n\n${page.body}\n\n`;
  }

  // Vault files list for link resolution
  fullPrompt += '## Existing Vault Files\n\n';
  for (const file of vaultFiles) {
    fullPrompt += `${file}\n`;
  }

  // --- Stage 8: Call LLM ---
  console.log('Calling LLM for consolidation...');

  const systemPrompt =
    'You are merging multiple wiki pages into a single comprehensive page. ' +
    'PRESERVE all unique content. Deduplicate only truly redundant passages. ' +
    'Your ENTIRE response must be wiki pages in ===FILE=== format. ' +
    'Start your response IMMEDIATELY with ===FILE=== on the first line.';

  const rawOutput = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

  const truncated = detectTruncation(rawOutput);
  if (truncated) {
    console.log(pc.yellow('  Warning: LLM output appears truncated'));
  }

  // --- Stage 9: Parse output ---
  const output = parseFileOutput(rawOutput);

  if (output.pages.length === 0) {
    const preview = rawOutput.slice(0, 800);
    throw new Error(
      'No wiki pages found in Claude output.\n\n' +
      'Claude responded with:\n' +
      '---\n' + preview + '\n---\n\n' +
      'Expected ===FILE=== separators but found none.',
    );
  }

  // The LLM should return exactly one concept page (the merged page)
  const mergedPage = output.pages[0];
  console.log(`  Parsed merged page: ${mergedPage.filename}`);

  // --- Stage 10: Content-loss sanity check ---
  const sourceTokens = rawTokens;
  const mergedTokens = estimateTokens(mergedPage.content);
  // Warn if merged output is less than 70% of total source content
  const contentWarning = mergedTokens < sourceTokens * 0.7;
  if (contentWarning) {
    console.log(pc.yellow(
      `  Warning: Merged page (~${mergedTokens} tokens) is significantly shorter ` +
      `than source pages (~${sourceTokens} tokens). Some content may have been lost.`,
    ));
  }

  // --- Stage 11: Rewrite links across entire vault ---
  console.log('Rewriting links across vault...');

  // Old names to replace: all source page names EXCEPT the target name
  // (if the target name is one of the source pages, links to it are already correct)
  const oldNames = new Set(pageNames.filter(n => n !== targetName));
  // Also add the target name if it's different from the merged page filename
  // (in case the LLM used a different filename)
  const actualTargetName = mergedPage.filename;

  let totalLinksRewritten = 0;
  const filesToUpdate: Array<{ path: string; content: string }> = [];

  // Scan ALL topics for cross-topic references
  const kbEntries = await fs.readdir(kbRoot, { withFileTypes: true });
  for (const entry of kbEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'prompts' || entry.name === 'reports') continue;

    const topicWikiDir = path.join(kbRoot, entry.name, 'wiki');
    try {
      await fs.access(topicWikiDir);
    } catch {
      continue;
    }

    const wikiFiles = await fs.readdir(topicWikiDir);
    for (const file of wikiFiles) {
      if (!file.endsWith('.md')) continue;
      const filePath = path.join(topicWikiDir, file);
      const fileName = file.replace(/\.md$/, '');

      // Skip source pages being merged (they'll be deleted)
      if (entry.name === topic && pageNameSet.has(fileName)) continue;

      const content = await fs.readFile(filePath, 'utf8');
      const { content: rewritten, count } = rewriteLinks(content, oldNames, actualTargetName);

      if (count > 0) {
        totalLinksRewritten += count;
        filesToUpdate.push({ path: filePath, content: rewritten });
      }
    }

    // Also check topic index.md files
    const topicIndexPath = path.join(kbRoot, entry.name, 'index.md');
    try {
      const content = await fs.readFile(topicIndexPath, 'utf8');
      const { content: rewritten, count } = rewriteLinks(content, oldNames, actualTargetName);
      if (count > 0) {
        totalLinksRewritten += count;
        filesToUpdate.push({ path: topicIndexPath, content: rewritten });
      }
    } catch { /* no index.md */ }
  }

  // Also rewrite links in the merged page content itself
  const { content: mergedContent, count: mergedLinkCount } = rewriteLinks(
    mergedPage.content, oldNames, actualTargetName,
  );
  if (mergedLinkCount > 0) {
    totalLinksRewritten += mergedLinkCount;
    mergedPage.content = mergedContent;
  }

  console.log(`  Rewrote ${totalLinksRewritten} links`);

  // --- Stage 12: Validate links ---
  console.log('Validating links...');

  const augmentedFiles = new Set(vaultFiles);
  // Add the new merged page
  augmentedFiles.add(`${topic}/wiki/${actualTargetName}`);
  augmentedFiles.add(`wiki/${actualTargetName}`);
  augmentedFiles.add(actualTargetName);
  // Remove old page names from the valid set
  for (const oldName of oldNames) {
    augmentedFiles.delete(`${topic}/wiki/${oldName}`);
    augmentedFiles.delete(`wiki/${oldName}`);
    augmentedFiles.delete(oldName);
  }

  // Add remaining wiki pages
  const diskPages = await fs.readdir(wikiDir);
  for (const file of diskPages) {
    if (!file.endsWith('.md')) continue;
    const name = file.replace(/\.md$/, '');
    if (!pageNameSet.has(name) || name === actualTargetName) {
      augmentedFiles.add(name);
      augmentedFiles.add(`wiki/${name}`);
    }
  }

  // Add raw source files
  const rawDir = path.join(kbRoot, topic, 'raw');
  try {
    const rawFiles = await fs.readdir(rawDir, { recursive: true });
    for (const file of rawFiles) {
      const f = file as string;
      augmentedFiles.add(`raw/${f}`);
      augmentedFiles.add(`raw/${f.replace(/\.[^.]+$/, '')}`);
    }
  } catch { /* no raw dir */ }

  const allContent = [
    mergedPage.content,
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

  // --- Stage 13: Delete old pages + write new/updated pages atomically ---
  console.log('Writing changes...');

  const today = new Date().toISOString().split('T')[0];

  // Merge raw_sources and concepts from all source pages
  const allRawSources = new Set<string>();
  const allConcepts = new Set<string>();
  for (const page of sourcePages.values()) {
    for (const src of page.frontmatter.raw_sources) allRawSources.add(src);
    for (const concept of page.frontmatter.concepts) allConcepts.add(concept);
  }
  // Also include what the LLM returned
  for (const src of mergedPage.raw_sources) allRawSources.add(src);
  for (const concept of mergedPage.concepts) allConcepts.add(concept);

  const allFilesToWrite: Array<{ path: string; content: string }> = [];

  // The merged page
  const mergedFrontmatter: Frontmatter = {
    source: 'agent',
    compiled: today,
    raw_sources: [...allRawSources],
    concepts: [...allConcepts],
  };
  allFilesToWrite.push({
    path: path.join(wikiDir, `${actualTargetName}.md`),
    content: stringifyFrontmatter(mergedFrontmatter, mergedPage.content),
  });

  // Updated connections page
  if (output.connections) {
    const connectionsFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: [...allRawSources],
      concepts: ['connections'],
    };
    allFilesToWrite.push({
      path: path.join(wikiDir, 'connections.md'),
      content: stringifyFrontmatter(connectionsFm, output.connections.content),
    });
  }

  // Updated topic index
  if (output.topicIndex) {
    const indexFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: [...allRawSources],
      concepts: [...allConcepts],
    };
    allFilesToWrite.push({
      path: path.join(kbRoot, topic, 'index.md'),
      content: stringifyFrontmatter(indexFm, output.topicIndex.content),
    });
  }

  // Add link-rewritten files from other pages/topics
  allFilesToWrite.push(...filesToUpdate);

  // Write all files atomically, then delete old pages
  const written: string[] = [];
  try {
    for (const file of allFilesToWrite) {
      await safeWrite(file.path, file.content, vaultPath);
      written.push(file.path);
    }

    // Delete old pages (only those that aren't the target)
    for (const oldName of oldNames) {
      const oldPath = path.join(wikiDir, `${oldName}.md`);
      await safeDelete(oldPath, vaultPath);
    }
  } catch (err) {
    // Rollback: delete newly written files
    for (const writtenPath of written) {
      try {
        await safeDelete(writtenPath, vaultPath);
      } catch {
        // Best effort
      }
    }
    throw err;
  }

  const pagesRemoved = [...oldNames];
  console.log(`  Deleted ${pagesRemoved.length} old pages: ${pagesRemoved.join(', ')}`);

  // --- Stage 14: Update compile state ---
  const statePath = path.join(kbRoot, '.compile-state.json');
  const state = await readState(statePath);

  if (state.topics[topic]) {
    // Update contributed_to: replace old page names with the new merged name
    for (const sourceEntry of Object.values(state.topics[topic].sources)) {
      sourceEntry.contributed_to = sourceEntry.contributed_to.map(
        pageName => oldNames.has(pageName) ? actualTargetName : pageName,
      );
      // Deduplicate
      sourceEntry.contributed_to = [...new Set(sourceEntry.contributed_to)];
    }
  }

  state.last_compile = new Date().toISOString();
  await writeState(statePath, state);

  // --- Stage 15: Regenerate master index ---
  const masterKbEntries = await fs.readdir(kbRoot, { withFileTypes: true });
  const topicSummaries: TopicSummary[] = [];

  for (const entry of masterKbEntries) {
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
  await safeWrite(path.join(kbRoot, 'index.md'), masterIndexContent, vaultPath);

  // --- Stage 16: Append to log.md ---
  await appendLogEntry(kbRoot, {
    operation: 'consolidate',
    topic,
    summary: `Consolidated ${pageNames.join(', ')} into ${actualTargetName}`,
  });

  // --- Stage 17: Return result ---
  const wikiContent = allFilesToWrite.map(f => f.content).join('\n\n');
  const wikiTokens = estimateTokens(wikiContent);
  const indexTokens = estimateTokens(masterIndexContent);
  const tokenSummary = formatTokenSummary(rawTokens, wikiTokens, indexTokens);

  console.log(tokenSummary);

  return {
    success: true,
    mergedPage: actualTargetName,
    pagesRemoved,
    linksRewritten: totalLinksRewritten,
    brokenLinks: brokenCount,
    contentWarning,
    tokenSummary,
  };
}
