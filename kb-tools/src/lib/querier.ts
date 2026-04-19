/**
 * Core query pipeline orchestrator.
 *
 * This is the "read" counterpart to compiler.ts and ingester.ts. While those
 * modules WRITE to the wiki, the querier READS from it to answer user questions.
 *
 * The pipeline navigates the compression pyramid top-down:
 *   1. Topic index (orientation -- what concepts exist)
 *   2. Wiki pages (synthesized understanding -- primary answer source)
 *   3. Raw sources (original material -- only when budget allows)
 *
 * The LLM synthesizes a markdown answer with a Sources Consulted section,
 * and the result can optionally be filed into <topic>/wiki/queries/ so the
 * exploration becomes a permanent part of the wiki alongside compiled pages.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaudeRaw } from './llm.js';
import { readTopicNotes } from './compiler.js';
import { estimateTokens, formatTokenSummary } from './token-counter.js';
import { appendLogEntry } from './activity-log.js';
import { scanDirectory } from './compiler.js';
import { safeWrite } from './safety.js';
import { stringifyFrontmatter } from './frontmatter.js';
import type { Frontmatter } from '../types/index.js';

/** Options for the query pipeline. */
export interface QueryOptions {
  promptName?: string;
  model?: string;
}

/** Result of a query run. */
export interface QueryResult {
  success: boolean;
  answer: string;       // Full markdown answer from LLM
  tokenSummary: string;
}

/**
 * Token budget for including raw source CONTENT in the prompt.
 * If the combined index + wiki + notes content is under this budget
 * (with 10K headroom), raw source content is included too.
 * Otherwise, only raw source paths are listed.
 */
const RAW_TOKEN_BUDGET = 150_000;

/**
 * Query the knowledge base on a topic.
 *
 * Reads layered context (index -> wiki -> raw with budget), constructs
 * a prompt with the user's question, calls the LLM, and returns the
 * synthesized answer. Also logs the operation to log.md.
 *
 * @param topic - The topic name to query against
 * @param question - The user's question
 * @param vaultPath - Path to the Obsidian vault root
 * @param options - Optional query settings
 * @returns QueryResult with the answer and token summary
 */
export async function queryTopic(
  topic: string,
  question: string,
  vaultPath: string,
  options?: QueryOptions,
): Promise<QueryResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Stage 1: Verify topic exists ---
  const wikiDir = path.join(kbRoot, topic, 'wiki');
  const indexPath = path.join(kbRoot, topic, 'index.md');

  let wikiDirExists = true;
  let indexExists = true;
  try { await fs.access(wikiDir); } catch { wikiDirExists = false; }
  try { await fs.access(indexPath); } catch { indexExists = false; }

  if (!wikiDirExists && !indexExists) {
    throw new Error(
      `Topic not found: no wiki pages at ${topic}/wiki/`,
    );
  }

  // --- Stage 2: Read topic index (Layer 1 -- always included) ---
  let indexContent = '';
  if (indexExists) {
    indexContent = await fs.readFile(indexPath, 'utf8');
  }

  // --- Stage 3: Read wiki pages (Layer 2 -- always included) ---
  let wikiContent = '';
  const wikiPages: Array<{ name: string; content: string }> = [];

  if (wikiDirExists) {
    const entries = await fs.readdir(wikiDir);
    const mdFiles = entries
      .filter(f => f.endsWith('.md'))
      .filter(f => f !== 'connections.md' && !f.startsWith('_'))
      .sort();

    for (const file of mdFiles) {
      const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
      const name = file.replace(/\.md$/, '');
      wikiPages.push({ name, content });
      wikiContent += content + '\n\n';
    }
  }

  // --- Stage 4: Read personal notes ---
  const notes = await readTopicNotes(kbRoot, topic);
  const notesContent = notes.map(n => n.content).join('\n\n');

  // --- Stage 5: Read raw sources (Layer 3 -- budget-dependent) ---
  const rawDir = path.join(kbRoot, topic, 'raw');
  let rawDirExists = true;
  try { await fs.access(rawDir); } catch { rawDirExists = false; }

  const rawPaths: string[] = [];
  let rawContent = '';
  let includeRawContent = false;

  if (rawDirExists) {
    // Recursively find all files in <topic>/raw/
    const rawFiles = new Set<string>();
    await scanDirectory(rawDir, rawDir, rawFiles);

    for (const file of rawFiles) {
      rawPaths.push(`raw/${file}`);
    }

    // Check token budget: if index + wiki + notes fits with 10K headroom, include raw content
    const existingTokens = estimateTokens(indexContent + wikiContent + notesContent);
    if (existingTokens + 10_000 < RAW_TOKEN_BUDGET) {
      includeRawContent = true;
      // Read raw source content
      for (const rawPath of rawPaths) {
        const fullPath = path.join(kbRoot, topic, rawPath);
        try {
          const content = await fs.readFile(fullPath, 'utf8');
          rawContent += `### ${rawPath}\n\n${content}\n\n`;
        } catch {
          // Skip unreadable files (PDFs without .md conversion, etc.)
        }
      }
    }
  }

  // --- Stage 6: Load query prompt template ---
  const promptTemplate = await loadPrompt(kbRoot, options?.promptName ?? 'query');

  // --- Stage 7: Construct full prompt ---
  let fullPrompt = promptTemplate;

  fullPrompt += `\n\n## Topic\n\n${topic}\n`;
  fullPrompt += `\n## Question\n\n${question}\n`;

  // Layer 1: Topic index
  if (indexContent) {
    fullPrompt += '\n## Topic Index\n\n';
    fullPrompt += indexContent + '\n';
  }

  // Layer 2: Wiki pages
  if (wikiPages.length > 0) {
    fullPrompt += '\n## Wiki Pages\n\n';
    for (const page of wikiPages) {
      fullPrompt += `### [[${page.name}]]\n\n${page.content}\n\n`;
    }
  }

  // Personal notes
  if (notes.length > 0) {
    fullPrompt += '\n## Personal Notes\n\n';
    for (const note of notes) {
      fullPrompt += `### ${note.relativePath}\n\n${note.content}\n\n`;
    }
  }

  // Layer 3: Raw sources (content or paths)
  if (rawPaths.length > 0) {
    if (includeRawContent && rawContent) {
      fullPrompt += '\n## Raw Sources\n\n';
      fullPrompt += rawContent;
    } else {
      fullPrompt += '\n## Raw Source Files (paths only -- content too large)\n\n';
      for (const p of rawPaths) {
        fullPrompt += `- ${p}\n`;
      }
    }
  }

  // --- Stage 8: Call LLM ---
  const systemPrompt =
    'You are answering a question about the user\'s personal knowledge base. ' +
    'Provide a clear, well-structured markdown answer with a Sources Consulted section at the end. ' +
    'Do NOT wrap your answer in any delimiters or metadata -- just output the answer directly.';

  const rawOutput = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

  // --- Stage 9: Log the query ---
  await appendLogEntry(kbRoot, {
    operation: 'query',
    topic,
    question,
    summary: `Answered: "${question}"`,
  });

  // --- Stage 10: Return result ---
  const inputTokens = estimateTokens(fullPrompt);
  const outputTokens = estimateTokens(rawOutput);
  const tokenSummary = formatTokenSummary(inputTokens, outputTokens, 0);

  return {
    success: true,
    answer: rawOutput,
    tokenSummary,
  };
}

/**
 * File a query result into the knowledge base as a saved wiki entry.
 *
 * Writes to <topic>/wiki/queries/ with standard wiki frontmatter so the
 * answer lives alongside compiled pages, remains discoverable in Obsidian,
 * and passes `kb validate`. The raw/ boundary is strictly respected --
 * nothing is ever written into raw/ by the system.
 *
 * @param kbRoot - Path to the kb/ root directory
 * @param vaultPath - Path to the Obsidian vault root (for safeWrite boundary checks)
 * @param topic - The topic name
 * @param question - The original question
 * @param answer - The LLM-generated answer to file
 * @returns The absolute path of the written file
 */
export async function fileQueryResult(
  kbRoot: string,
  vaultPath: string,
  topic: string,
  question: string,
  answer: string,
): Promise<string> {
  const queriesDir = path.join(kbRoot, topic, 'wiki', 'queries');
  await fs.mkdir(queriesDir, { recursive: true });

  // Generate filename: query-YYYY-MM-DD-slug.md
  const date = new Date().toISOString().split('T')[0];
  const slug = question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  const filename = `query-${date}-${slug}.md`;
  const filePath = path.join(queriesDir, filename);

  // Use the standard wiki frontmatter schema so `kb validate` passes.
  // raw_sources and concepts require min-1 entries; the literal 'query'
  // marker identifies the page as a saved query rather than a compiled concept.
  const frontmatter: Frontmatter = {
    source: 'agent',
    compiled: date,
    raw_sources: ['query'],
    concepts: ['query', slug || 'untitled'],
  };

  const body = [
    `# Query: ${question}`,
    '',
    `**Question:** ${question}`,
    '',
    answer,
    '',
  ].join('\n');

  await safeWrite(filePath, stringifyFrontmatter(frontmatter, body), vaultPath);

  return filePath;
}
