/**
 * Core lint pipeline -- hybrid deterministic + LLM health check.
 *
 * This is the quality assurance tool for the knowledge base. Like eslint
 * for code, lintTopic() surfaces concrete, actionable findings about what
 * is missing, stale, disconnected, or contradictory.
 *
 * The pipeline has two kinds of analysis:
 *
 * **Deterministic (no LLM needed):**
 *   - Staleness: Compares current file hashes against compile state hashes
 *     to find sources that changed since last compile. Traces through
 *     contributed_to to identify which wiki pages are affected.
 *   - Orphans: Builds a link graph from all wiki pages and finds concept
 *     pages with zero inbound links (excluding connections and _-prefixed).
 *
 * **LLM-powered (semantic understanding required):**
 *   - Gap analysis: Concepts in raw sources missing from wiki pages
 *   - Contradictions: Conflicting claims between sources
 *   - Suggestions: Questions to investigate, sources to find
 *   - Schema review: Convention adherence and prompt quality
 *
 * The deterministic results are passed to the LLM as context so it
 * does not waste tokens re-checking them.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaudeRaw } from './llm.js';
import { readTopicNotes } from './compiler.js';
import { extractWikilinks } from './link-validator.js';
import { estimateTokens, formatTokenSummary } from './token-counter.js';
import { safeWrite } from './safety.js';
import { readState } from './state.js';
import { appendLogEntry } from './activity-log.js';

/** Options for the lint pipeline. */
export interface LintOptions {
  promptName?: string;
  model?: string;
}

/** A raw source whose content hash no longer matches compile state. */
export interface StaleSource {
  sourcePath: string;
  affectedPages: string[];
  oldHash: string;
  newHash: string;
}

/** A wiki page with no inbound links from other pages. */
export interface OrphanPage {
  filename: string;
}

/** Result of a lint run. */
export interface LintResult {
  success: boolean;
  report: string;          // Full markdown report
  staleCount: number;
  orphanCount: number;
  reportPath: string;      // Path where report was saved
  tokenSummary: string;
}

/**
 * Lint a topic's wiki for quality issues.
 *
 * Runs deterministic checks (staleness, orphans) and LLM-powered semantic
 * analysis (gaps, contradictions, suggestions, schema review). Produces a
 * structured markdown report saved to reports/{topic}-lint.md.
 *
 * @param topic - The topic name to audit
 * @param vaultPath - Path to the Obsidian vault root
 * @param options - Optional lint settings
 * @returns LintResult with the full report and issue counts
 */
export async function lintTopic(
  topic: string,
  vaultPath: string,
  options?: LintOptions,
): Promise<LintResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Stage 1: Resolve vault, verify topic exists ---
  const wikiDir = path.join(kbRoot, topic, 'wiki');
  const rawDir = path.join(kbRoot, topic, 'raw');

  let wikiDirExists = true;
  let rawDirExists = true;
  try { await fs.access(wikiDir); } catch { wikiDirExists = false; }
  try { await fs.access(rawDir); } catch { rawDirExists = false; }

  if (!wikiDirExists && !rawDirExists) {
    throw new Error(
      `Topic not found: no wiki pages at ${topic}/wiki/ and no raw sources at ${topic}/raw/`,
    );
  }

  // --- Stage 2: Read wiki pages ---
  const wikiFiles: string[] = [];
  const wikiPageContents = new Map<string, string>();

  if (wikiDirExists) {
    const entries = await fs.readdir(wikiDir);
    const mdFiles = entries.filter(f => f.endsWith('.md')).sort();

    for (const file of mdFiles) {
      const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
      wikiFiles.push(file);
      wikiPageContents.set(file, content);
    }
  }

  // --- Stage 3: Staleness detection ---
  const statePath = path.join(kbRoot, '.compile-state.json');
  const state = await readState(statePath);
  const topicState = state.topics[topic];
  const staleResults: StaleSource[] = [];

  if (topicState) {
    for (const [sourcePath, entry] of Object.entries(topicState.sources)) {
      // Source paths in compile state may be stored in two forms:
      //   - Topic-relative: "raw/filename.pdf" (correct)
      //   - With topic prefix: "raw/topic-name/filename.pdf" (legacy bug)
      // Try the expected path first, then strip the duplicate topic name.
      const topicRelativePath = path.join(kbRoot, topic, sourcePath);

      // Strip duplicated topic name: "raw/topic/file" -> "raw/file"
      const dedupedSourcePath = sourcePath.replace(
        new RegExp(`^(raw/)${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`),
        '$1',
      );
      const dedupedPath = path.join(kbRoot, topic, dedupedSourcePath);

      let fullPath: string;
      try {
        await fs.access(topicRelativePath);
        fullPath = topicRelativePath;
      } catch {
        fullPath = dedupedPath;
      }

      let currentHash: string;
      try {
        const content = await fs.readFile(fullPath);
        currentHash = createHash('sha256').update(content).digest('hex');
      } catch {
        staleResults.push({
          sourcePath,
          affectedPages: entry.contributed_to,
          oldHash: entry.hash,
          newHash: 'FILE_DELETED',
        });
        continue;
      }
      if (currentHash !== entry.hash) {
        staleResults.push({
          sourcePath,
          affectedPages: entry.contributed_to,
          oldHash: entry.hash,
          newHash: currentHash,
        });
      }
    }
  }

  // --- Stage 4: Orphan detection via link graph ---
  // Build set of concept pages (exclude connections, _-prefixed)
  const conceptPages = new Set<string>();
  for (const file of wikiFiles) {
    const name = file.replace(/\.md$/, '');
    if (name !== 'connections' && !name.startsWith('_')) {
      conceptPages.add(name);
    }
  }

  // Build inbound link map from ALL wiki pages (including connections and index)
  const inboundLinks = new Map<string, Set<string>>();
  for (const page of conceptPages) {
    inboundLinks.set(page, new Set());
  }

  // Scan all wiki pages for outbound links
  for (const file of wikiFiles) {
    const filename = file.replace(/\.md$/, '');
    const content = wikiPageContents.get(file)!;
    const links = extractWikilinks(content);
    for (const link of links) {
      const target = path.basename(link.target);
      if (conceptPages.has(target) && target !== filename) {
        inboundLinks.get(target)!.add(filename);
      }
    }
  }

  // Also scan topic index for inbound links
  try {
    const indexContent = await fs.readFile(
      path.join(kbRoot, topic, 'index.md'),
      'utf8',
    );
    const indexLinks = extractWikilinks(indexContent);
    for (const link of indexLinks) {
      const target = path.basename(link.target);
      if (conceptPages.has(target)) {
        inboundLinks.get(target)!.add('_topic_index');
      }
    }
  } catch { /* no index file -- that's fine */ }

  const orphans: OrphanPage[] = [...conceptPages]
    .filter(page => {
      const inbound = inboundLinks.get(page);
      return !inbound || inbound.size === 0;
    })
    .map(filename => ({ filename }));

  // --- Stage 5: Read raw sources ---
  const rawSourceContents: Array<{ path: string; content: string }> = [];
  if (rawDirExists) {
    const rawEntries = await fs.readdir(rawDir, { recursive: true });
    const rawMdFiles = (rawEntries as string[]).filter(f => f.endsWith('.md'));
    for (const file of rawMdFiles) {
      const content = await fs.readFile(path.join(rawDir, file), 'utf8');
      rawSourceContents.push({ path: `raw/${file}`, content });
    }
  }

  // --- Stage 6: Read personal notes ---
  const notes = await readTopicNotes(kbRoot, topic);

  // --- Stage 7: Read CLAUDE.md and prompt templates for schema review ---
  let readmeContent = '';
  try {
    readmeContent = await fs.readFile(path.join(kbRoot, 'CLAUDE.md'), 'utf8');
  } catch { /* no CLAUDE.md -- skip */ }

  let compilePromptContent = '';
  let ingestPromptContent = '';
  try {
    compilePromptContent = await fs.readFile(
      path.join(kbRoot, 'prompts', 'compile.md'),
      'utf8',
    );
  } catch { /* no compile prompt */ }
  try {
    ingestPromptContent = await fs.readFile(
      path.join(kbRoot, 'prompts', 'ingest.md'),
      'utf8',
    );
  } catch { /* no ingest prompt */ }

  // --- Stage 8: Load lint prompt template ---
  const promptTemplate = await loadPrompt(kbRoot, options?.promptName ?? 'lint');

  // --- Stage 9: Construct full LLM prompt ---
  let fullPrompt = promptTemplate;

  fullPrompt += `\n\n## Topic\n\n${topic}\n`;

  // Deterministic findings (so LLM doesn't re-check these)
  fullPrompt += '\n## Deterministic Findings\n\n';

  fullPrompt += '### Staleness\n\n';
  if (staleResults.length > 0) {
    for (const stale of staleResults) {
      const status = stale.newHash === 'FILE_DELETED' ? 'DELETED' : 'CHANGED';
      fullPrompt += `- **${stale.sourcePath}** (${status}) -- affects: ${stale.affectedPages.join(', ')}\n`;
    }
  } else {
    fullPrompt += 'All sources are up to date.\n';
  }

  fullPrompt += '\n### Orphan Pages\n\n';
  if (orphans.length > 0) {
    for (const orphan of orphans) {
      fullPrompt += `- ${orphan.filename}\n`;
    }
  } else {
    fullPrompt += 'No orphan pages detected.\n';
  }

  // Wiki page content
  fullPrompt += '\n## Wiki Pages\n\n';
  for (const file of wikiFiles) {
    const name = file.replace(/\.md$/, '');
    if (name !== 'connections' && !name.startsWith('_')) {
      const content = wikiPageContents.get(file)!;
      fullPrompt += `### ${name}\n\n${content}\n\n`;
    }
  }

  // Raw source content
  if (rawSourceContents.length > 0) {
    fullPrompt += '\n## Raw Sources\n\n';
    for (const source of rawSourceContents) {
      fullPrompt += `### ${source.path}\n\n${source.content}\n\n`;
    }
  }

  // Personal notes
  if (notes.length > 0) {
    fullPrompt += '\n## Personal Notes\n\n';
    for (const note of notes) {
      fullPrompt += `### ${note.relativePath}\n\n${note.content}\n\n`;
    }
  }

  // README and prompt templates for schema review
  if (readmeContent) {
    fullPrompt += '\n## CLAUDE.md\n\n' + readmeContent + '\n';
  }
  if (compilePromptContent) {
    fullPrompt += '\n## Compile Prompt Template\n\n' + compilePromptContent + '\n';
  }
  if (ingestPromptContent) {
    fullPrompt += '\n## Ingest Prompt Template\n\n' + ingestPromptContent + '\n';
  }

  // Topic index
  try {
    const indexContent = await fs.readFile(
      path.join(kbRoot, topic, 'index.md'),
      'utf8',
    );
    fullPrompt += '\n## Topic Index\n\n' + indexContent + '\n';
  } catch { /* no index */ }

  // --- Stage 10: Call LLM for semantic analysis ---
  const systemPrompt =
    'You are auditing a knowledge base topic for quality. ' +
    'Output a structured analysis with Gaps, Contradictions, Suggestions, ' +
    'and Schema Review sections. Be specific and cite sources.';

  const llmOutput = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

  // --- Stage 11: Assemble full report ---
  const now = new Date();
  const timestamp = now.toISOString().replace('T', ' ').slice(0, 16);

  let report = `# Lint Report: ${topic}\n\n`;
  report += `_Generated: ${timestamp}_\n\n`;

  // Staleness section (deterministic)
  report += '## Staleness\n\n';
  if (staleResults.length > 0) {
    for (const stale of staleResults) {
      const status = stale.newHash === 'FILE_DELETED' ? 'DELETED' : 'CHANGED';
      report += `- **${stale.sourcePath}** (${status})\n`;
      report += `  Affected wiki pages: ${stale.affectedPages.join(', ')}\n`;
    }
  } else {
    report += 'All wiki pages are up to date.\n';
  }

  // Orphan pages section (deterministic)
  report += '\n## Orphan Pages\n\n';
  if (orphans.length > 0) {
    for (const orphan of orphans) {
      report += `- ${orphan.filename}\n`;
    }
  } else {
    report += 'No orphan pages detected.\n';
  }

  // LLM output (Gaps, Contradictions, Suggestions, Schema Review)
  report += '\n' + llmOutput.trim() + '\n';

  // --- Stage 12: Write report to reports/{topic}-lint.md ---
  const reportsDir = path.join(kbRoot, 'reports');
  await fs.mkdir(reportsDir, { recursive: true });

  const reportPath = path.join(reportsDir, `${topic}-lint.md`);
  await safeWrite(reportPath, report, vaultPath);

  // --- Stage 13: Append to log.md ---
  const issues: string[] = [];
  if (staleResults.length > 0) issues.push(`${staleResults.length} stale source(s)`);
  if (orphans.length > 0) issues.push(`${orphans.length} orphan page(s)`);
  const summary = issues.length > 0
    ? `Found: ${issues.join(', ')}`
    : 'No structural issues found';

  await appendLogEntry(kbRoot, {
    operation: 'lint',
    topic,
    summary,
  });

  // --- Stage 14: Return LintResult ---
  const inputTokens = estimateTokens(fullPrompt);
  const outputTokens = estimateTokens(llmOutput);
  const tokenSummary = formatTokenSummary(inputTokens, outputTokens, 0);

  return {
    success: true,
    report,
    staleCount: staleResults.length,
    orphanCount: orphans.length,
    reportPath,
    tokenSummary,
  };
}
