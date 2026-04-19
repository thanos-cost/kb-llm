/**
 * `kb init` command -- bootstraps the knowledge base inside an Obsidian vault.
 *
 * Performs these steps in order:
 * 1. Determine vault path (from --vault-path flag or interactive prompt)
 * 2. Validate that the vault path exists on disk
 * 3. Create the kb/ folder structure (raw/, wiki/, index/, prompts/, notes/, reports/)
 * 4. Write the CLAUDE.md skill file to kb/ root
 * 5. Initialize an empty .compile-state.json
 * 6. Save .kbrc.json config at the project root
 *
 * The command is idempotent -- running it twice is safe. createVaultStructure
 * uses recursive mkdir (no-op if dirs exist), safeWrite overwrites CLAUDE.md,
 * and writeState overwrites the compile state.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import url from 'node:url';
import readline from 'node:readline/promises';
import { createVaultStructure, resolveKbRoot } from '../lib/vault.js';
import { safeWrite } from '../lib/safety.js';
import { writeState } from '../lib/state.js';
import { saveConfig, configExists, loadConfig } from '../lib/config.js';
import { generateMasterIndex } from '../lib/index-generator.js';
import { EMPTY_STATE } from '../types/index.js';

/**
 * The CLAUDE.md content serves as the "skill file" -- the master document that
 * tells any agent (Claude Code, Claude Cowork) how the knowledge base works,
 * what operations are available, and what rules must be followed.
 */
const README_CONTENT = `# Knowledge Base System

This folder contains an LLM-compiled knowledge base. Raw sources are collected by the user
and compiled by an LLM into structured, interlinked wiki pages.

## Operating Modes

Detect the mode from the current working directory:

| Condition | Mode | Behaviour |
|-----------|------|-----------|
| CWD contains \`raw/\`, \`wiki/\`, \`notes/\` subfolders | **Topic mode** | All operations scoped to this topic. The folder name IS the topic. |
| CWD contains topic-named folders (no \`raw/\`, \`wiki/\`, \`notes/\` directly) | **Cross-topic mode** | Can read/write across multiple topics. Use for comparisons, cross-references, and master index updates. |

### Topic Mode

- All reads and writes stay within this folder unless explicitly cross-referencing another topic.
- The topic name is the folder name (e.g., \`personal-development-jung\`).
- Paths are relative: \`raw/\`, \`wiki/\`, \`notes/\`, \`index.md\`.

### Cross-Topic Mode

- Address topics by folder name: \`personal-development-jung/wiki/concept\`.
- Update \`index.md\` (master index) at kb root when topics are added or compiled.

## Folder Structure

Each topic is a self-contained folder:

\`\`\`
kb/
├── CLAUDE.md              # This file (system guide)
├── index.md               # Master index -- all topics overview
├── prompts/               # Prompt templates for operations
├── reports/               # Lint reports and diagnostic output
├── log.md                 # Activity log
├── <topic>/               # One folder per topic
│   ├── raw/               # User's source material. NEVER modified by agent.
│   ├── wiki/              # Agent-compiled wiki pages
│   ├── notes/             # User's personal notes. NEVER modified by agent.
│   └── index.md           # Topic index -- navigation for this topic
\`\`\`

## Operations

| Operation | Command | Prompt | Description |
|-----------|---------|--------|-------------|
| Initialize | \`kb init\` | N/A | Create folder structure and configuration |
| Compile | \`kb compile <topic>\` | \`prompts/compile.md\` | Raw sources -> structured, referenced wiki pages |
| Ingest | \`kb ingest <topic> <file>\` | \`prompts/ingest.md\` | Integrate a single new source into an existing topic wiki |
| Query | \`kb query <topic> "<question>"\` | \`prompts/query.md\` | Ask questions, get synthesized answers citing sources |
| Consolidate | \`kb consolidate <topic> <pages...>\` | \`prompts/consolidate.md\` | Merge overlapping wiki pages into a single comprehensive page |
| Convert | \`kb convert <topic>\` | N/A | Convert PDFs in raw/ to structured markdown for section-level linking |
| Lint | \`kb lint <topic>\` | \`prompts/lint.md\` | Audit topic for gaps, staleness, orphans, quality issues |
| Validate | \`kb validate\` | N/A | Check frontmatter schema across all wiki pages |

## Frontmatter Convention

Every agent-written file includes YAML frontmatter:

\`\`\`yaml
---
source: agent
compiled: YYYY-MM-DD
raw_sources:
  - "[[raw/book-title.pdf]]"
  - "[[raw/article-title.md]]"
concepts:
  - concept-name
  - another-concept
---
\`\`\`

## Linking Rules

- Wiki-to-wiki (same topic): \`[[concept-name]]\` (bare filename)
- Wiki-to-raw (same topic): \`[[raw/source-file|Display Name]]\`
- Wiki-to-notes (same topic): \`[[notes/2026-01-15|2026-01-15]]\`
- Cross-topic links: \`[[../other-topic/wiki/concept]]\`
- Index-to-wiki: \`[[wiki/concept|Summary text]]\`
- Always quote wikilinks in YAML frontmatter values

## Rules for Agents

1. **NEVER modify, move, or delete files in \`raw/\` or \`notes/\`** -- inviolable boundary
2. **ALWAYS include valid frontmatter** on every file you write
3. **ALWAYS validate wikilinks** against actual files before writing
4. **Start queries at indexes**, drill down only as needed
5. **Regenerate topic index** after every compilation
6. **Write atomically** -- use temp files, validate, then move to final location
7. **Stay within the topic** -- all output belongs to the active topic
8. **Update the master index** (root \`index.md\`) when topic stats change

## Capture Workflow

When the user types the single word \`capture\` in a Claude Code conversation
inside the kb folder, treat it as a command to fold the conversation's insights
into the wiki. Do this even if it is the only word in the message.

Steps:

1. Detect mode from the current working directory (topic vs. cross-topic).
   In cross-topic mode, identify which topic(s) the conversation covered
   and operate within each relevant topic folder.
2. Review the full conversation. Identify questions explored, arguments made,
   analyses reached, insights surfaced, and directions taken.
3. For each insight, decide whether it extends an existing wiki page or
   warrants a new page.
4. Update existing wiki pages with new insights, examples, or connections.
   Preserve existing content -- do not overwrite unless clearly superseded.
5. Create new wiki pages in \`wiki/\` for concepts not already covered.
6. Regenerate the topic index (\`index.md\`) to reflect the new state.
7. Respect the boundaries: NEVER write into \`raw/\` or \`notes/\`.
8. Write synthesised knowledge, not conversation transcripts. Reference
   raw sources and notes where applicable using the linking rules above.
9. Ensure every new or updated page carries valid frontmatter.

Report back a short summary: which pages were updated, which were created,
and what new concepts were added to the topic index.

The user may also type capture mid-conversation to checkpoint progress --
treat it the same way each time.

## Compression Pyramid

\`\`\`
         Index       (~1% of content)  -- What exists, navigation
         Wiki        (~10-15%)         -- Synthesised understanding
         Raw Sources (100%)            -- Original material
\`\`\`

Queries navigate top-down. Compilation flows bottom-up.

## State Tracking

\`.compile-state.json\` tracks file hashes, prompt hashes, and compilation timestamps.
It is derived state (gitignored) and can be regenerated by re-hashing all raw sources.
`;

/**
 * The init command handler. Called by Commander with parsed options.
 */
export async function initCommand(options: { vaultPath?: string; json?: boolean }): Promise<void> {
  let vaultPath = options.vaultPath;

  // Step 1: Determine vault path -- from flag or interactive prompt
  if (!vaultPath) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    try {
      vaultPath = await rl.question('Enter the path to your Obsidian vault: ');
    } finally {
      rl.close();
    }
  }

  // Strip surrounding quotes (users often paste paths with quotes for spaces)
  vaultPath = vaultPath.replace(/^['"]|['"]$/g, '');

  // Normalize the path (resolve ~, .., etc.)
  vaultPath = path.resolve(vaultPath);

  // Step 2: Validate that the vault path exists on disk
  try {
    await fs.access(vaultPath);
  } catch {
    console.error(`Vault path does not exist: ${vaultPath}`);
    process.exit(1);
  }

  // Step 3: Check for existing config with different vault path
  const cwd = process.cwd();
  if (await configExists(cwd)) {
    const existing = await loadConfig(cwd);
    if (path.resolve(existing.vault_path) !== vaultPath) {
      console.warn(
        `Warning: Existing config points to ${existing.vault_path}, switching to ${vaultPath}`,
      );
    }
  }

  // Step 4: Create folder structure (raw/, wiki/, index/, prompts/, notes/)
  await createVaultStructure(vaultPath);

  // Step 5: Write CLAUDE.md skill file to kb/ root
  const kbRoot = resolveKbRoot(vaultPath);
  const readmePath = path.join(kbRoot, 'CLAUDE.md');
  await safeWrite(readmePath, README_CONTENT, vaultPath);

  // Step 5b: Copy compile.md prompt template to vault (skip if exists)
  const compilePromptDest = path.join(kbRoot, 'prompts', 'compile.md');
  try {
    await fs.access(compilePromptDest);
    // Already exists -- don't overwrite user customizations
  } catch {
    let promptContent: string;
    try {
      const promptSrcPath = path.join(
        path.dirname(url.fileURLToPath(import.meta.url)),
        '..', 'prompts', 'compile.md',
      );
      promptContent = await fs.readFile(promptSrcPath, 'utf8');
    } catch {
      // Fallback: minimal prompt if the bundled template cannot be found
      promptContent = [
        '# Compile Wiki',
        '',
        '<!-- Run kb init again after installation to get the full prompt template. -->',
        '',
        'Compile raw source material into structured wiki pages.',
        'Create one page per concept with [[concept-name]] wikilinks.',
      ].join('\n');
    }
    await safeWrite(compilePromptDest, promptContent, vaultPath);
  }

  // Step 6: Write empty compile state (skip if exists to preserve build cache)
  const statePath = path.join(kbRoot, '.compile-state.json');
  try {
    await fs.access(statePath);
    // Already exists -- don't overwrite build cache
  } catch {
    await writeState(statePath, EMPTY_STATE);
  }

  // Step 6b: Create activity log (per Phase 3 requirement LOG-01)
  const logPath = path.join(kbRoot, 'log.md');
  try {
    await fs.access(logPath);
    // log.md already exists -- don't overwrite
  } catch {
    await fs.writeFile(logPath, '# Activity Log\n\n');
  }

  // Step 6b2: Create empty master index so users see it immediately.
  // Regenerated with real content on every compile run.
  const masterIndexPath = path.join(kbRoot, 'index.md');
  try {
    await fs.access(masterIndexPath);
    // index.md already exists -- don't overwrite (preserve user or compile output)
  } catch {
    await safeWrite(masterIndexPath, generateMasterIndex([]), vaultPath);
  }

  // Step 6c: Copy ingest prompt template to vault (alongside compile template)
  const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
  const ingestPromptDest = path.join(kbRoot, 'prompts', 'ingest.md');
  try {
    await fs.access(ingestPromptDest);
    // Already exists -- don't overwrite user customizations
  } catch {
    try {
      const ingestPromptSrc = path.join(__dirname, '..', 'prompts', 'ingest.md');
      const ingestPromptContent = await fs.readFile(ingestPromptSrc, 'utf8');
      await safeWrite(ingestPromptDest, ingestPromptContent, vaultPath);
    } catch {
      // Fallback: write minimal ingest prompt if source not found
      await safeWrite(
        ingestPromptDest,
        '# Ingest Source\n\nYou are integrating a new source into an existing wiki.\n',
        vaultPath,
      );
    }
  }

  // Step 6d: Copy query prompt template to vault
  const queryPromptDest = path.join(kbRoot, 'prompts', 'query.md');
  try {
    await fs.access(queryPromptDest);
    // Already exists -- don't overwrite user customizations
  } catch {
    try {
      const queryPromptSrc = path.join(__dirname, '..', 'prompts', 'query.md');
      const queryPromptContent = await fs.readFile(queryPromptSrc, 'utf8');
      await safeWrite(queryPromptDest, queryPromptContent, vaultPath);
    } catch {
      await safeWrite(
        queryPromptDest,
        '# Query Knowledge Base\n\nAnswer the user\'s question using the provided knowledge base context.\n\nInclude a ## Sources Consulted section at the end.\n',
        vaultPath,
      );
    }
  }

  // Step 6e: Copy consolidate prompt template to vault
  const consolidatePromptDest = path.join(kbRoot, 'prompts', 'consolidate.md');
  try {
    await fs.access(consolidatePromptDest);
    // Already exists -- don't overwrite user customizations
  } catch {
    try {
      const consolidatePromptSrc = path.join(__dirname, '..', 'prompts', 'consolidate.md');
      const consolidatePromptContent = await fs.readFile(consolidatePromptSrc, 'utf8');
      await safeWrite(consolidatePromptDest, consolidatePromptContent, vaultPath);
    } catch {
      await safeWrite(
        consolidatePromptDest,
        '# Consolidate Wiki Pages\n\nMerge multiple wiki pages into a single comprehensive page.\nPreserve all unique content. Deduplicate only truly redundant passages.\n',
        vaultPath,
      );
    }
  }

  // Step 6f: Copy lint prompt template to vault
  const lintPromptDest = path.join(kbRoot, 'prompts', 'lint.md');
  try {
    await fs.access(lintPromptDest);
    // Already exists -- don't overwrite user customizations
  } catch {
    try {
      const lintPromptSrc = path.join(__dirname, '..', 'prompts', 'lint.md');
      const lintPromptContent = await fs.readFile(lintPromptSrc, 'utf8');
      await safeWrite(lintPromptDest, lintPromptContent, vaultPath);
    } catch {
      await safeWrite(
        lintPromptDest,
        '# Knowledge Base Health Check\n\nAudit this topic for gaps, contradictions, and quality issues.\n',
        vaultPath,
      );
    }
  }

  // Step 7: Save config
  // Preserve an existing model choice; otherwise default to the 1M-context
  // Opus so compilation uses a model-appropriate batch budget and warning tier.
  let existingModel: string | undefined;
  if (await configExists(cwd)) {
    try {
      existingModel = (await loadConfig(cwd)).model;
    } catch {
      // Invalid existing config -- fall through to defaulting
    }
  }
  await saveConfig(
    { vault_path: vaultPath, model: existingModel ?? 'claude-opus-4-6[1m]' },
    cwd,
  );

  // Step 8: Output results
  const result = {
    vault_path: vaultPath,
    kb_root: kbRoot,
    created: [
      'kb/prompts/',
      'kb/reports/',
      'kb/CLAUDE.md',
      'kb/index.md',
      'kb/prompts/compile.md',
      'kb/prompts/ingest.md',
      'kb/prompts/query.md',
      'kb/prompts/consolidate.md',
      'kb/prompts/lint.md',
      'kb/log.md',
      'kb/.compile-state.json',
      '.kbrc.json',
    ],
  };

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`Initialized knowledge base at ${kbRoot}`);
    console.log('');
    console.log('Created:');
    for (const item of result.created) {
      console.log(`  ${item}`);
    }
    console.log('');
    console.log('Next steps:');
    console.log('  1. Create a topic folder: kb/<topic>/raw/');
    console.log('  2. Add raw source files to kb/<topic>/raw/');
    console.log('  3. Run `kb compile <topic>` to compile wiki pages');
    console.log('  4. Run `kb query <topic> "your question"` to query the wiki');
  }
}
