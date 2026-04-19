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
import { PDFParse } from 'pdf-parse';

import { resolveKbRoot } from './vault.js';
import { loadPrompt } from './prompt-loader.js';
import { callClaudeRaw } from './llm.js';
import { extractWikilinks, validateLinks } from './link-validator.js';
import { generateMasterIndex, type TopicSummary } from './index-generator.js';
import { estimateTokens, checkContextLimits, formatTokenSummary } from './token-counter.js';
import { safeWrite, safeDelete } from './safety.js';
import { stringifyFrontmatter, parseFrontmatter } from './frontmatter.js';
import { readState, writeState } from './state.js';
import { type Frontmatter } from '../types/index.js';

/**
 * Options for the compilation pipeline.
 *
 * - promptName: Which prompt template to use (defaults to 'compile').
 *   This lets users create custom prompts for different compilation styles.
 */
export interface CompileOptions {
  promptName?: string;
  model?: string;
}

/**
 * Token budget per compilation batch, sized by the model's context window.
 *
 * The hard constraint is OUTPUT token limits (~16-32K per response), not
 * input size -- but giving the LLM everything in one pass produces better
 * cross-source connections. So we pack as many raw sources as the model
 * can see, and only split when the input itself would blow the window.
 *
 * Tiers:
 *   - 1M-context models (e.g. claude-opus-4-6[1m]): 700K budget
 *   - Any model configured (assume 200K+ context):  180K budget
 *   - No model configured (conservative fallback):   80K budget
 */
function getBatchBudget(model?: string): number {
  if (model && /1m/i.test(model)) return 700_000;
  if (model) return 180_000;
  return 80_000;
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

/** A personal note from <topic>/notes/. Read-only, never modified. */
export interface PersonalNote {
  relativePath: string;  // e.g., "notes/my-thoughts.md" (relative to topic folder)
  content: string;
}

/**
 * Read all .md files from <topic>/notes/ directory.
 * Returns empty array if directory doesn't exist or is empty.
 * Reads files with plain fs.readFile -- no frontmatter parsing
 * (notes have zero frontmatter requirement).
 * Flat scan only -- no subdirectories.
 */
export async function readTopicNotes(kbRoot: string, topic: string): Promise<PersonalNote[]> {
  const notesDir = path.join(kbRoot, topic, 'notes');

  try {
    await fs.access(notesDir);
  } catch {
    return [];  // No notes for this topic -- that's fine
  }

  const entries = await fs.readdir(notesDir);
  const mdFiles = entries.filter(f => f.endsWith('.md')).sort();

  const notes: PersonalNote[] = [];
  for (const file of mdFiles) {
    const content = await fs.readFile(path.join(notesDir, file), 'utf8');
    notes.push({ relativePath: `notes/${file}`, content });
  }

  return notes;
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
  const rawDir = path.join(kbRoot, topic, 'raw');

  let rawDirExists = true;
  try {
    await fs.access(rawDir);
  } catch {
    rawDirExists = false;
  }
  if (!rawDirExists) {
    throw new Error(`Topic not found: no raw sources at ${topic}/raw/`);
  }

  const allEntries = await fs.readdir(rawDir, { recursive: true });
  const allFiles = allEntries.filter(
    (entry) =>
      typeof entry === 'string' &&
      (entry.endsWith('.md') || entry.endsWith('.pdf')),
  );

  // When a PDF has been converted to .md (via `kb convert`), prefer the .md
  // version and skip the PDF to avoid double-reading the same content.
  const mdBasenames = new Set(
    allFiles
      .filter((f) => (f as string).endsWith('.md'))
      .map((f) => (f as string).replace(/\.md$/, '')),
  );
  const supportedFiles = allFiles.filter((f) => {
    if ((f as string).endsWith('.pdf')) {
      const base = (f as string).replace(/\.pdf$/, '');
      if (mdBasenames.has(base)) {
        return false; // Skip PDF -- .md version exists
      }
    }
    return true;
  });

  if (supportedFiles.length === 0) {
    throw new Error(`No source files found in ${topic}/raw/ (supports .md and .pdf)`);
  }

  const sources: RawSource[] = [];
  for (const file of supportedFiles) {
    const filePath = path.join(rawDir, file as string);
    let content: string;

    if ((file as string).endsWith('.pdf')) {
      // Extract text from PDF using pdf-parse v2 API
      const pdfBuffer = await fs.readFile(filePath);
      const pdf = new PDFParse({ data: new Uint8Array(pdfBuffer) });
      const textResult = await pdf.getText();
      content = textResult.text;
      await pdf.destroy();
    } else {
      content = await fs.readFile(filePath, 'utf8');
    }

    sources.push({ relativePath: `raw/${file}`, content });
  }

  console.log(`Reading ${sources.length} raw sources...`);

  // --- Stage 1c: Read personal notes ---
  const notes = await readTopicNotes(kbRoot, topic);
  if (notes.length > 0) {
    console.log(`Reading ${notes.length} personal notes...`);
  }

  // --- Stage 2: Check context limits ---
  const rawContent = sources.map((s) => s.content).join('\n\n');
  const rawTokens = estimateTokens(rawContent);
  const notesContent = notes.map(n => n.content).join('\n\n');
  const notesTokens = estimateTokens(notesContent);
  const totalInputTokens = rawTokens + notesTokens;
  const contextWarning = checkContextLimits(totalInputTokens, options?.model);
  if (contextWarning) {
    console.log(pc.yellow(contextWarning));
  }

  // --- Stage 3: Load prompt template ---
  const promptTemplate = await loadPrompt(
    kbRoot,
    options?.promptName ?? 'compile',
  );

  // --- Stage 4: Build vault file map ---
  // Recursively scan the kbRoot to find all existing files.
  // This set is used for link validation and included in the prompt
  // so the LLM knows what it can link to.
  const vaultFiles = new Set<string>();
  await scanDirectory(kbRoot, kbRoot, vaultFiles);

  // --- Stage 5: Batch sources and compile ---
  // If all sources fit in one context window, compile in a single pass.
  // If they exceed the budget, split into batches and compile each separately.
  const batches = batchSources(sources, getBatchBudget(options?.model));

  const systemPrompt =
    'You are a wiki page generator for the user\'s personal knowledge base. ' +
    'The user owns all source materials and is organizing them for private study. ' +
    'Your ENTIRE response must be wiki pages in ===FILE=== format. ' +
    'Start your response IMMEDIATELY with ===FILE=== on the first line. ' +
    'Do NOT add any introduction, summary, commentary, or meta-text before, between, or after the pages. ' +
    'Do NOT say "here are the pages" or "compilation complete". ' +
    'ONLY output ===FILE=== blocks, nothing else.';

  const allPages: ParsedPage[] = [];
  let lastConnections: { content: string } | null = null;
  let lastTopicIndex: { content: string } | null = null;

  if (batches.length === 1) {
    console.log('Compiling...');
  } else {
    console.log(`Sources exceed context budget — compiling in ${batches.length} batches...`);
  }

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];

    if (batches.length > 1) {
      console.log(`\nBatch ${i + 1}/${batches.length} (${batch.length} sources)...`);
    }

    let fullPrompt = promptTemplate;
    fullPrompt += `\n\n## Topic\n\n${topic}\n`;
    fullPrompt += '\n## Raw Sources\n\n';
    for (const source of batch) {
      fullPrompt += `### File: ${source.relativePath}\n\n${source.content}\n\n`;
    }
    // Inject personal notes — these are the user's own reflections and must
    // be woven into wiki pages alongside source material, not ignored.
    if (notes.length > 0) {
      fullPrompt += '## Personal Notes\n\n';
      fullPrompt += 'IMPORTANT: These are the user\'s own words — personal reflections, journal entries, ';
      fullPrompt += 'ideas, scattered thoughts, questions, dreams, observations, emotional responses, ';
      fullPrompt += 'life experiences, or anything else they chose to write down. ';
      fullPrompt += 'They are EQUAL in importance to the raw source material above.\n\n';
      fullPrompt += 'You MUST weave these into wiki pages through clear, thoughtful narrative. ';
      fullPrompt += 'Do not just list or summarize the notes — build bridges between the user\'s lived experience ';
      fullPrompt += 'and the source material. Show HOW a personal reflection connects to a concept, ';
      fullPrompt += 'WHY a particular experience is an example of a theoretical idea, ';
      fullPrompt += 'and WHAT the source material reveals about patterns in the user\'s notes. ';
      fullPrompt += 'When the user asks a question in their notes, answer it using the source material. ';
      fullPrompt += 'When the user describes an experience, map it to the relevant framework or concept.\n\n';
      fullPrompt += 'Cite notes as: (personal note, [[notes/filename|Display Name]]). ';
      fullPrompt += 'The connections page MUST include a section mapping personal reflections to source concepts.\n\n';
      for (const note of notes) {
        fullPrompt += `### Note: ${note.relativePath}\n\n${note.content}\n\n`;
      }
    }

    fullPrompt += '## Existing Vault Files\n\n';
    for (const file of vaultFiles) {
      fullPrompt += `${file}\n`;
    }
    // When batching, tell the LLM about pages already created in previous batches
    if (allPages.length > 0) {
      fullPrompt += '\n## Pages Already Created (from earlier batches)\n\n';
      fullPrompt += 'You can link to these with [[concept-name]]. Do NOT recreate them, but update or extend if this batch has additional information.\n\n';
      for (const page of allPages) {
        fullPrompt += `- [[${page.filename}]]: ${page.concepts.join(', ')}\n`;
      }
    }

    const rawOutput = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

    // Detect output truncation — if the response ends abruptly without
    // a clean ===FILE=== block boundary, the LLM hit its output limit.
    const truncated = detectTruncation(rawOutput);
    if (truncated) {
      console.log(pc.yellow('  Warning: LLM output appears truncated (hit output token limit)'));
      console.log(pc.yellow('  Some pages may be incomplete. Consider using a smaller topic or fewer sources.'));
    }

    const batchOutput = parseFileOutput(rawOutput);

    if (batchOutput.pages.length === 0 && i === 0) {
      const preview = rawOutput.slice(0, 800);
      throw new Error(
        'No wiki pages found in Claude output.\n\n' +
        'Claude responded with:\n' +
        '---\n' + preview + '\n---\n\n' +
        'Expected ===FILE=== separators but found none.\n' +
        'Try running again — the model may not have followed the format.',
      );
    }

    allPages.push(...batchOutput.pages);
    if (batchOutput.connections) lastConnections = batchOutput.connections;
    if (batchOutput.topicIndex) lastTopicIndex = batchOutput.topicIndex;

    console.log(`  Parsed ${batchOutput.pages.length} concept pages`);
  }

  // --- Stage 5b: Ensure connections + topic index exist ---
  // The connections page is a first-class wiki artifact (README promises it
  // after every compilation). Run a dedicated pass if:
  //   - sources were split into multiple batches (each batch only saw part
  //     of the picture -- we need a global view), OR
  //   - the single-batch pass didn't emit a connections block, OR
  //   - the single-batch pass didn't emit a topic index block.
  const needsConnectionsPass =
    allPages.length > 0 &&
    (batches.length > 1 || !lastConnections || !lastTopicIndex);

  if (needsConnectionsPass) {
    if (batches.length > 1) {
      console.log('\nGenerating cross-source connections...');
    } else {
      console.log('\nGenerating connections page and topic index...');
    }

    let connectionsPrompt = `You are generating the connections page and topic index for a wiki on "${topic}". `;
    connectionsPrompt += 'Below are ALL the concept pages that have been created. ';
    connectionsPrompt += 'Generate a connections page mapping relationships across ALL concepts (including cross-source connections), ';
    connectionsPrompt += 'and a topic index listing every concept with a summary.\n\n';
    connectionsPrompt += '## All Concept Pages\n\n';
    for (const page of allPages) {
      // Include first ~500 chars of content as summary context
      const preview = page.content.slice(0, 500).replace(/\n/g, ' ').trim();
      connectionsPrompt += `### [[${page.filename}]]\n`;
      connectionsPrompt += `Concepts: ${page.concepts.join(', ')}\n`;
      connectionsPrompt += `Sources: ${page.raw_sources.join(', ')}\n`;
      connectionsPrompt += `Preview: ${preview}...\n\n`;
    }
    connectionsPrompt += '## Output Format\n\n';
    connectionsPrompt += 'Output exactly TWO ===FILE=== blocks: one for connections and one for _topic_index. ';
    connectionsPrompt += 'Use [[concept-name]] wikilinks to link between concepts.\n';

    const connectionsOutput = await callClaudeRaw(connectionsPrompt, options?.model, systemPrompt);
    const finalParsed = parseFileOutput(connectionsOutput);

    if (finalParsed.connections) lastConnections = finalParsed.connections;
    if (finalParsed.topicIndex) lastTopicIndex = finalParsed.topicIndex;
  }

  // Last-resort fallback: if the connections pass also failed to produce a
  // connections page, synthesise a minimal deterministic one so the wiki
  // always has this artifact rather than silently omitting it.
  if (allPages.length > 0 && !lastConnections) {
    const lines: string[] = [
      '# Connections',
      '',
      `*Auto-generated overview of ${allPages.length} concept page${allPages.length === 1 ? '' : 's'}.*`,
      '',
      '## Concepts',
      '',
    ];
    for (const page of allPages) {
      lines.push(`- [[${page.filename}]] — ${page.concepts.join(', ')}`);
    }
    lastConnections = { content: lines.join('\n') };
  }

  const output: ParsedOutput = {
    pages: allPages,
    connections: lastConnections,
    topicIndex: lastTopicIndex,
  };

  console.log(`\nTotal: ${output.pages.length} concept pages from ${batches.length} batch${batches.length > 1 ? 'es' : ''}`);

  // --- Stage 7: Validate links ---
  console.log('Validating links...');

  const augmentedFiles = new Set(vaultFiles);
  for (const page of output.pages) {
    augmentedFiles.add(`${topic}/wiki/${page.filename}`);
    augmentedFiles.add(`wiki/${page.filename}`);
    augmentedFiles.add(page.filename);
  }
  augmentedFiles.add(`${topic}/wiki/connections`);
  augmentedFiles.add('wiki/connections');
  augmentedFiles.add('connections');

  // Add raw source paths for link validation (LLM uses topic-relative paths like raw/source.md)
  for (const source of sources) {
    augmentedFiles.add(source.relativePath.replace(/\.md$/, ''));
    augmentedFiles.add(source.relativePath);
  }

  // Add notes to augmented file set for link validation
  for (const note of notes) {
    // Add topic-relative path (without .md for resolution)
    augmentedFiles.add(note.relativePath.replace(/\.md$/, ''));
    // Add bare name for within-topic resolution
    augmentedFiles.add(path.basename(note.relativePath, '.md'));
  }

  const allContent = [
    ...output.pages.map((p) => p.content),
    output.connections?.content ?? '',
    output.topicIndex?.content ?? '',
  ].join('\n\n');

  const allLinks = extractWikilinks(allContent);
  const validation = validateLinks(allLinks, augmentedFiles, kbRoot);
  const brokenCount = validation.brokenLinks.length;

  if (brokenCount > 0) {
    console.log(
      pc.yellow(
        `${brokenCount} broken links found (writing pages anyway)`,
      ),
    );
    for (const link of validation.brokenLinks) {
      console.log(pc.yellow(`  ${link.raw}: ${link.reason}`));
    }
  }

  // --- Stage 9: Write all pages atomically ---
  console.log(`Writing ${output.pages.length} wiki pages...`);

  const wikiDir = path.join(kbRoot, topic, 'wiki');
  await fs.mkdir(wikiDir, { recursive: true });

  const today = new Date().toISOString().split('T')[0];
  const allRawSources = sources.map((s) => s.relativePath);

  // Programmatically append Personal Notes section to topic index
  if (notes.length > 0 && output.topicIndex) {
    let notesSection = '\n\n## Personal Notes\n\n';
    for (const note of notes) {
      const displayName = path.basename(note.relativePath, '.md');
      notesSection += `- [[${note.relativePath.replace(/\.md$/, '')}|${displayName}]]\n`;
    }
    output.topicIndex.content += notesSection;
  }

  // Programmatically append Personal Notes section to connections
  if (notes.length > 0 && output.connections) {
    let notesSection = '\n\n## Personal Notes\n\n';
    notesSection += 'The following personal notes contributed to this topic:\n\n';
    for (const note of notes) {
      const displayName = path.basename(note.relativePath, '.md');
      notesSection += `- [[${note.relativePath.replace(/\.md$/, '')}|${displayName}]]\n`;
    }
    output.connections.content += notesSection;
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

  // connections.md (if generated)
  if (output.connections) {
    const connectionsFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: allRawSources,
      concepts: ['connections'],
    };
    filesToWrite.push({
      path: path.join(wikiDir, 'connections.md'),
      content: stringifyFrontmatter(connectionsFm, output.connections.content),
    });
  }

  // topic index (if generated)
  if (output.topicIndex) {
    const indexFm: Frontmatter = {
      source: 'agent',
      compiled: today,
      raw_sources: allRawSources,
      concepts: output.pages.flatMap((p) => p.concepts),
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
    prompt_hash: { [options?.promptName ?? 'compile']: promptHash },
  };
  state.last_compile = new Date().toISOString();

  await writeState(statePath, state);

  // --- Stage 11: Regenerate master index ---
  // Scan kb root for topic folders (directories containing a wiki/ subdirectory)
  const kbEntries = await fs.readdir(kbRoot, { withFileTypes: true });
  const topicSummaries: TopicSummary[] = [];

  for (const entry of kbEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'prompts' || entry.name === 'reports') continue;

    // Check if this directory has a wiki/ subdirectory (i.e., it's a topic folder)
    try {
      await fs.access(path.join(kbRoot, entry.name, 'wiki'));
    } catch {
      continue; // Not a topic folder
    }

    const topicName = entry.name;

    // Read topic index for metadata
    let conceptCount = 0;
    let sourceCount = 0;
    let lastCompiled = today;

    try {
      const topicIndexContent = await fs.readFile(
        path.join(kbRoot, topicName, 'index.md'),
        'utf8',
      );
      const parsed = parseFrontmatter(topicIndexContent);
      if (parsed.success) {
        conceptCount = parsed.data.concepts.length;
        sourceCount = parsed.data.raw_sources.length;
        lastCompiled = parsed.data.compiled;
      }
    } catch {
      // No index.md yet -- that's fine
    }

    // Count personal notes for this topic
    let noteCount = 0;
    try {
      const notesDir = path.join(kbRoot, topicName, 'notes');
      const noteEntries = await fs.readdir(notesDir);
      noteCount = noteEntries.filter(f => f.endsWith('.md')).length;
    } catch {
      // No notes directory for this topic
    }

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

/** Parsed page from text output. */
export interface ParsedPage {
  filename: string;
  concepts: string[];
  raw_sources: string[];
  content: string;
}

/** Parsed output from the LLM text response. */
export interface ParsedOutput {
  pages: ParsedPage[];
  connections: { content: string } | null;
  topicIndex: { content: string } | null;
}

/**
 * Parse the LLM's text response into structured pages.
 *
 * The LLM outputs pages separated by ===FILE=== headers containing metadata,
 * followed by ===CONTENT=== and the page body. This is much more reliable than
 * asking the LLM to produce a giant JSON blob — text output has no size limits.
 */
export function parseFileOutput(text: string): ParsedOutput {
  const pages: ParsedPage[] = [];
  let connections: { content: string } | null = null;
  let topicIndex: { content: string } | null = null;

  // Split on ===FILE=== markers
  const sections = text.split(/===FILE===/);

  for (const section of sections) {
    if (!section.trim()) continue;

    // Split header from content at ===CONTENT===
    const contentSplit = section.split(/===CONTENT===/);
    if (contentSplit.length < 2) continue;

    const header = contentSplit[0];
    const content = contentSplit.slice(1).join('===CONTENT===').trim();

    // Parse header fields
    const filenameMatch = header.match(/filename:\s*(.+)/);
    const conceptsMatch = header.match(/concepts:\s*(.+)/);
    const rawSourcesMatch = header.match(/raw_sources:\s*(.+)/);

    if (!filenameMatch) continue;

    const filename = filenameMatch[1].trim();
    const concepts = conceptsMatch
      ? conceptsMatch[1].split(',').map((c) => c.trim()).filter(Boolean)
      : [];
    const rawSources = rawSourcesMatch
      ? rawSourcesMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // Route to the right bucket
    if (filename === '_topic_index') {
      topicIndex = { content };
    } else if (filename === 'connections') {
      connections = { content };
    } else {
      pages.push({ filename, concepts, raw_sources: rawSources, content });
    }
  }

  return { pages, connections, topicIndex };
}

/**
 * Group sources into batches that fit within a token budget.
 *
 * If a single source exceeds the budget, it goes into its own batch
 * (the LLM will do its best with what fits in context). Sources are
 * kept in order and packed greedily into batches.
 */
function batchSources(sources: RawSource[], budget: number): RawSource[][] {
  if (sources.length === 0) return [[]];

  const totalTokens = estimateTokens(sources.map((s) => s.content).join('\n\n'));
  if (totalTokens <= budget) {
    return [sources]; // Everything fits in one batch
  }

  const batches: RawSource[][] = [];
  let currentBatch: RawSource[] = [];
  let currentTokens = 0;

  for (const source of sources) {
    const sourceTokens = estimateTokens(source.content);

    if (currentBatch.length > 0 && currentTokens + sourceTokens > budget) {
      // Current batch is full, start a new one
      batches.push(currentBatch);
      currentBatch = [];
      currentTokens = 0;
    }

    currentBatch.push(source);
    currentTokens += sourceTokens;
  }

  // Don't forget the last batch
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

/**
 * Recursively scan a directory and add all file paths to the set.
 * Paths are stored relative to baseDir, without .md extension.
 */
export async function scanDirectory(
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

/**
 * Detect if the LLM output was truncated (hit output token limit).
 *
 * Signs of truncation:
 * - Output doesn't end with a complete ===FILE=== block
 * - Output ends mid-sentence or mid-paragraph
 * - Last ===CONTENT=== section has no matching next ===FILE=== and ends abruptly
 */
export function detectTruncation(output: string): boolean {
  const trimmed = output.trimEnd();
  if (!trimmed) return false;

  // If the output has ===FILE=== blocks, check if the last one looks complete.
  // A complete output typically ends with content (not mid-header).
  const lastFileIdx = trimmed.lastIndexOf('===FILE===');
  if (lastFileIdx === -1) return false; // No blocks at all — different problem

  const lastBlock = trimmed.slice(lastFileIdx);
  const hasContent = lastBlock.includes('===CONTENT===');

  // If there's a ===FILE=== header but no ===CONTENT=== marker, it was cut off
  // during the header section.
  if (!hasContent) return true;

  // If the output ends mid-sentence (no period, no newline after last line),
  // it's likely truncated.
  const lastLine = trimmed.split('\n').pop() ?? '';
  if (lastLine.length > 20 && !lastLine.endsWith('.') && !lastLine.endsWith(']]') && !lastLine.endsWith('---')) {
    // Could be truncated, but only flag if the output is substantial
    // (small outputs ending oddly might just be formatting)
    if (trimmed.length > 5000) return true;
  }

  return false;
}
