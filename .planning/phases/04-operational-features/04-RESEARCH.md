# Phase 4: Operational Features - Research

**Researched:** 2026-04-08
**Domain:** CLI query engine + wiki health-check (lint) for a markdown knowledge base
**Confidence:** HIGH

## Summary

Phase 4 adds two new CLI commands -- `kb query` and `kb lint` -- that make the existing knowledge base useful for day-to-day work. Both commands follow the established single-LLM-call subprocess pattern (`callClaudeRaw`) and reuse extensive existing infrastructure: prompt templates via `loadPrompt()`, wiki reading via `scanDirectory()` and `readTopicNotes()`, link graph analysis via `extractWikilinks()` and `validateLinks()`, compile state via `readState()`, and activity logging via `appendLogEntry()`.

The query command implements a layered drill-down flow (index first, wiki pages on demand, raw sources only when needed) to keep token costs low -- this mirrors the compression pyramid architecture that is the project's core thesis. The lint command combines deterministic checks (staleness via hash comparison, orphan pages via link graph traversal) with LLM-powered analysis (gap detection, contradiction identification, schema review). A key architectural insight is that lint should feel like `eslint` for knowledge -- producing concrete, actionable findings rather than vague quality assessments.

**Primary recommendation:** Implement query and lint as two independent library modules (`querier.ts` and `linter.ts`) following the exact same pipeline architecture as `compiler.ts` and `ingester.ts`. Both modules compose existing library functions and add their own LLM call with a new prompt template. The init command must be updated to copy `query.md` and `lint.md` prompt templates. The `LogEntry` type must be extended to accept `'query'` and `'lint'` operation types.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Single-shot CLI command: `kb query <topic> "<question>"` -- same subprocess pattern as compile and ingest
- LLM receives the query prompt template + topic index, then drills into wiki pages and raw sources as needed (layered flow: index first, drill down only when needed)
- Output: Markdown answer printed to terminal with a "Sources consulted" section citing which wiki pages and raw sources were used
- Every query operation logged to `log.md` via `appendLogEntry()` with the question and a brief summary of what was answered
- New prompt template: `query.md` created by `kb init`, loaded by `loadPrompt()`
- `--save` flag writes the query result to `raw/{topic}/reports/` as a timestamped markdown file (e.g., `query-2026-04-08-what-causes-fusion.md`)
- Filed results are automatically picked up on next compile or ingest (Phase 2 decision: compiler reads all files in `raw/{topic}/` recursively)
- Without `--save`, result is terminal-only -- ephemeral
- Filed results get `source: query` marker so the wiki can distinguish query-derived knowledge from original sources
- `kb lint <topic>` outputs structured markdown to terminal with clear sections
- Lint report sections: Gaps, Staleness, Orphans & Missing Links, Suggestions, Schema Review
- Report also saved to `reports/{topic}-lint.md` for persistent review in Obsidian
- LLM-powered analysis for gaps, suggestions, and schema review; staleness and orphan detection are deterministic
- Lint operation logged to `log.md`
- Schema review included as a section within `kb lint` output, not a separate command
- LLM reads README.md, prompt templates, sample of compiled wiki pages, and the topic index for schema review
- Schema review identifies: convention drift, prompt improvement opportunities, missing instructions

### Claude's Discretion
- Exact query prompt template content and layered drill-down instructions
- How to detect "concepts in raw but missing from wiki" for gap analysis (LLM comparison vs deterministic extraction)
- Lint report markdown formatting and section ordering
- How to identify contradictions (LLM semantic analysis)
- Query result filename format and content structure
- Error handling for queries on topics with no compiled wiki

### Deferred Ideas (OUT OF SCOPE)
- Learning view compilation (mentioned in Phase 2 context as future work) -- could be a separate phase or v2 feature
- `kb compile --all` for bulk compilation across all topics
- `--dry-run` flag for previewing operations
- Sub-topic splitting for large topics (SCAL-01)
- Cross-topic dependency tracking (SCAL-03)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| QURY-01 | User can query the knowledge base and get synthesized answers using the layered flow: index -> wiki -> raw drill-down | Query module uses `loadPrompt('query')` + layered context construction. Read topic index first (~1% of content), include wiki pages relevant to the question, include raw sources only when wiki coverage is insufficient. Single `callClaudeRaw()` call with all context assembled by the CLI. |
| QURY-02 | Query prompt template instructs the LLM to start at indexes and drill down only as needed -- not context-stuff everything | Prompt template explains the compression pyramid and instructs the LLM to cite index-level information when sufficient, request wiki-level detail only for relevant concepts, and drill to raw sources only for specifics not in the wiki. The CLI constructs context in layers. |
| QURY-03 | Query response cites which wiki pages and raw sources were consulted | Query prompt template requires a "## Sources Consulted" section listing all wiki pages and raw sources referenced in the answer, using standard `[[wikilink]]` format. |
| QURY-04 | Valuable query results can be filed back into the wiki as new pages -- explorations compound | `--save` flag writes query result to `raw/{topic}/reports/query-{date}-{slug}.md` with `source: query` frontmatter marker. Picked up automatically by next compile/ingest since compiler reads `raw/{topic}/` recursively. |
| HLTH-01 | User can audit a topic for gaps -- concepts mentioned in raw sources but missing from wiki | LLM-powered gap analysis: send raw source content + wiki page list to LLM, ask it to identify concepts in raw that have no corresponding wiki coverage. Deterministic extraction not reliable for semantic concept matching. |
| HLTH-02 | User can audit a topic for staleness -- wiki pages compiled from sources that have since changed | Deterministic check: `readState()` provides stored hashes per source. Re-hash current files on disk with `createHash('sha256')`. Compare. Pages whose contributing sources have changed hashes are stale. Uses existing `CompileState.topics[topic].sources` with `contributed_to` field. |
| HLTH-03 | Lint identifies orphan pages (no inbound links), missing cross-references, and contradictions | Orphans and missing cross-refs are deterministic: `extractWikilinks()` on all wiki pages builds a link graph, then check which pages have zero inbound links. Contradictions require LLM semantic analysis. |
| HLTH-04 | Lint suggests new questions to investigate and new sources to look for | LLM-powered: send wiki content summary + activity log to LLM, ask for investigation suggestions based on gaps, thin coverage areas, and topics mentioned but not sourced. |
| HLTH-05 | Lint reviews schema (README.md, prompt templates) against actual wiki growth and suggests improvements | LLM-powered: send README.md, prompt templates, sample wiki pages, and topic index to LLM. Asks for convention drift detection, prompt improvement opportunities, and missing instructions for observed patterns. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| commander | ^14.0.3 | CLI command registration | Already in use -- `query` and `lint` commands register here |
| picocolors | ^1.1.1 | Terminal coloring for output | Already in use for all CLI output |
| zod | ^4.3.6 | Schema validation | Already in use for frontmatter, config, compile state |
| gray-matter | ^4.0.3 | YAML frontmatter parsing/stringifying | Already in use for all frontmatter operations |
| diff | ^8.0.4 | Line-based diffing (used by change-detector) | Already in use |
| write-file-atomic | ^7.0.1 | Atomic file writes | Already in use via safeWrite() |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| node:crypto | built-in | SHA-256 hashing for staleness detection | Lint staleness check re-hashes source files |
| node:fs/promises | built-in | File I/O | Reading wiki/raw/index files for query context and lint analysis |
| node:path | built-in | Path manipulation | All file path operations |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| LLM gap detection | Keyword extraction + set difference | Too brittle for semantic concept matching -- "neural networks" vs "deep learning" would miss the relationship |
| Single LLM call for lint | Multiple targeted LLM calls | Single call is the established project pattern and keeps cost predictable. However, lint analysis spans multiple concerns (gaps, contradictions, schema) -- may need a longer prompt. Still one call. |

**Installation:**
```bash
# No new packages needed -- all dependencies already installed
```

## Architecture Patterns

### Recommended Project Structure
```
kb-tools/src/
  commands/
    query.ts          # NEW: kb query <topic> "<question>" command handler
    lint.ts           # NEW: kb lint <topic> command handler
  lib/
    querier.ts        # NEW: query pipeline orchestrator (like compiler.ts / ingester.ts)
    linter.ts         # NEW: lint pipeline orchestrator
    activity-log.ts   # MODIFY: extend LogEntry.operation union to include 'query' | 'lint'
  prompts/
    query.md          # NEW: query prompt template (bundled, copied by init)
    lint.md           # NEW: lint prompt template (bundled, copied by init)
  commands/init.ts    # MODIFY: copy query.md and lint.md during init
  cli.ts              # MODIFY: register query and lint commands
```

### Pattern 1: Pipeline Orchestrator (established pattern -- follow exactly)

**What:** Each major operation is a pipeline orchestrator module (like `compiler.ts` and `ingester.ts`) that reads inputs, calls the LLM, processes output, writes results, and logs the operation.

**When to use:** For both `querier.ts` and `linter.ts`.

**Example (querier.ts pipeline stages):**
```typescript
// Follow the exact same structure as ingester.ts:
export async function queryTopic(
  topic: string,
  question: string,
  vaultPath: string,
  options?: QueryOptions,
): Promise<QueryResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // Stage 1: Verify topic exists (check wiki/ and index/)
  // Stage 2: Read topic index (compression pyramid top layer)
  // Stage 3: Read wiki pages (middle layer -- all included for LLM to select from)
  // Stage 4: Read raw sources list (bottom layer -- paths only, not content)
  // Stage 5: Read personal notes
  // Stage 6: Check context limits
  // Stage 7: Load query prompt template
  // Stage 8: Construct full prompt (index + wiki pages + raw source paths + question)
  // Stage 9: Call LLM via callClaudeRaw()
  // Stage 10: (Optional) If --save, write to raw/{topic}/reports/
  // Stage 11: Append to log.md
  // Stage 12: Return QueryResult
}
```

### Pattern 2: Command Handler (established pattern -- follow exactly)

**What:** Each CLI command has a thin handler in `commands/` that loads config, calls the pipeline, and displays results. Error handling wraps the pipeline call in try/catch with colored error output.

**When to use:** For `commands/query.ts` and `commands/lint.ts`.

**Example:**
```typescript
// Same pattern as compile.ts / ingest.ts:
export async function queryCommand(
  topic: string,
  question: string,
  options: { save?: boolean; model?: string; json?: boolean },
): Promise<void> {
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(err.message));
    process.exit(1);
  }

  try {
    const result = await queryTopic(topic, question, config.vault_path, {
      model: options.model,
    });

    if (options.save) {
      // Write to raw/{topic}/reports/...
    }

    // Display answer
    console.log(result.answer);
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(`Query failed: ${err.message}`));
    process.exit(1);
  }
}
```

### Pattern 3: Deterministic + LLM Hybrid Analysis (NEW for lint, follows existing principles)

**What:** Lint combines deterministic checks (staleness, orphans) with LLM-powered analysis (gaps, contradictions, schema review) in a single pipeline. Deterministic results are computed first and included in the LLM prompt so it doesn't waste tokens on things we can check programmatically.

**When to use:** For `linter.ts`.

**Example:**
```typescript
export async function lintTopic(
  topic: string,
  vaultPath: string,
  options?: LintOptions,
): Promise<LintResult> {
  const kbRoot = resolveKbRoot(vaultPath);

  // --- Deterministic stages (no LLM needed) ---
  // Stage 1: Read wiki pages and raw sources
  // Stage 2: Staleness check (hash comparison via readState + createHash)
  // Stage 3: Orphan detection (link graph via extractWikilinks)
  // Stage 4: Missing cross-references (link graph analysis)

  // --- LLM-powered stages ---
  // Stage 5: Load lint prompt template
  // Stage 6: Construct prompt with: wiki content, raw source content,
  //          deterministic findings, README.md, prompt templates
  // Stage 7: Call LLM for gaps, contradictions, suggestions, schema review
  // Stage 8: Parse LLM output into structured sections

  // --- Output stages ---
  // Stage 9: Combine deterministic + LLM results into report
  // Stage 10: Write report to reports/{topic}-lint.md
  // Stage 11: Append to log.md
  // Stage 12: Return LintResult
}
```

### Pattern 4: Prompt Template with Layered Context (NEW for query)

**What:** The query prompt template instructs the LLM to navigate the compression pyramid top-down: start with the topic index for orientation, look through wiki pages for synthesized understanding, and reference raw sources only when the wiki doesn't cover a specific detail.

**When to use:** For the `query.md` prompt template.

**Design considerations:**
- The CLI constructs context by including ALL relevant material (index + wiki pages + raw source paths), but the prompt instructs the LLM to prioritize index/wiki over raw
- Raw source content MAY be included if the topic is small enough; for larger topics, only raw source file paths are included (the LLM can cite them by path without reading full content)
- Token budget management via `estimateTokens()` determines how much raw content to include
- Activity log (`log.md`) can be included as temporal context

### Anti-Patterns to Avoid
- **Context stuffing everything into the query prompt:** The whole point of the compression pyramid is efficiency. Include the topic index + wiki pages first. Only include raw source content when the topic is small (under ~50K tokens total). For larger topics, include raw source file paths but not content.
- **Making lint fully deterministic:** Gap detection and contradiction finding REQUIRE semantic understanding. A keyword-matching approach would miss paraphrases, synonyms, and conceptual equivalences.
- **Making lint fully LLM-powered:** Staleness (hash comparison) and orphan detection (link graph traversal) are perfectly deterministic. Wasting LLM tokens on these is wasteful and less reliable.
- **Separate commands for each lint check:** The CONTEXT.md decision is clear -- one `kb lint <topic>` command produces a comprehensive report with all sections.
- **Writing filed query results with agent frontmatter:** Filed query results use `source: query` marker (not `source: agent`) to distinguish query-derived knowledge from compiled output. This needs a new frontmatter pattern -- the filed result is written directly (not through the compilation pipeline), so it uses a simpler header format rather than the full Zod-validated Frontmatter schema.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Staleness detection | Custom file-watching or date comparison | `readState()` + `createHash('sha256')` | Compile state already tracks per-source hashes with `contributed_to` mapping. Just re-hash and compare. |
| Orphan page detection | Custom graph traversal library | `extractWikilinks()` from `link-validator.ts` | Already extracts all `[[wikilinks]]` from content. Build an adjacency map, find nodes with zero inbound edges. |
| Link graph building | Custom regex for link extraction | `extractWikilinks()` + simple Map accumulation | The regex is already tested and handles all wikilink variants. |
| LLM subprocess calls | Direct child_process spawn | `callClaudeRaw()` from `llm.ts` | Handles env cleaning, stdin piping, error handling. Proven pattern. |
| Prompt loading | fs.readFile with manual path construction | `loadPrompt()` from `prompt-loader.ts` | Correct path resolution, helpful error message on missing template. |
| Activity logging | Manual file appending | `appendLogEntry()` from `activity-log.ts` | Handles log creation, timestamp formatting, entry structure. |
| Atomic file writes | Direct fs.writeFile | `safeWrite()` from `safety.ts` | Atomic writes + raw/notes boundary protection. |
| Token estimation | Character counting or word counting | `estimateTokens()` from `token-counter.ts` | Calibrated 1.3 words-per-token heuristic, slightly overestimates (safe). |

**Key insight:** Phase 4 is mostly composition of existing infrastructure. The new code is (1) two pipeline orchestrators that compose existing library functions, (2) two prompt templates with domain-specific instructions, and (3) CLI command registration. Very little new infrastructure needed.

## Common Pitfalls

### Pitfall 1: Including ALL raw source content in query prompt
**What goes wrong:** Token budget blown for large topics. A topic with 50 sources could have 200K+ tokens of raw content alone.
**Why it happens:** Wanting to give the LLM maximum context.
**How to avoid:** Build context in layers. Always include topic index. Always include wiki pages. Include raw source content ONLY when total tokens are under the context budget (use `estimateTokens()` to check). For larger topics, include raw source file paths only (so the answer can cite them without reading them).
**Warning signs:** `checkContextLimits()` returning warnings during query execution.

### Pitfall 2: Query result filed to wrong location
**What goes wrong:** Filed query results saved outside `raw/{topic}/` and not picked up by compile/ingest.
**Why it happens:** Misunderstanding the file path convention.
**How to avoid:** Filed results go to `raw/{topic}/reports/query-{date}-{slug}.md`. The compiler reads `raw/{topic}/` recursively (confirmed by `scanDirectory()` using `{ recursive: true }` on `fs.readdir`), so the `reports/` subdirectory is automatically included.
**Warning signs:** Filed query results not appearing in next compilation.

### Pitfall 3: Staleness check missing the `contributed_to` mapping
**What goes wrong:** Lint reports a source as changed but can't tell which wiki pages are stale.
**Why it happens:** Looking at source hashes but forgetting to trace through `contributed_to` array.
**How to avoid:** The compile state structure is:
```typescript
state.topics[topic].sources[sourcePath] = {
  hash: string,          // Content hash at time of compilation
  compiled_at: string,   // When this source was last compiled
  contributed_to: string[], // Wiki page filenames this source contributed to
}
```
When a source hash changes, ALL pages in its `contributed_to` list are stale.

### Pitfall 4: LogEntry type not extended for new operations
**What goes wrong:** TypeScript compilation error because `'query'` and `'lint'` aren't valid `LogEntry.operation` values.
**Why it happens:** Current type is `operation: 'ingest' | 'compile'`.
**How to avoid:** Extend the union: `operation: 'ingest' | 'compile' | 'query' | 'lint'`. Also need to add appropriate optional fields -- query entries need a `question` field; lint entries need no additional fields.
**Warning signs:** TypeScript errors when calling `appendLogEntry()` with operation `'query'` or `'lint'`.

### Pitfall 5: Lint report directory not created
**What goes wrong:** Writing lint report to `reports/{topic}-lint.md` fails because `reports/` directory doesn't exist.
**Why it happens:** The `reports/` directory is not part of the original `KB_DIRS` created by `kb init`.
**How to avoid:** Use `fs.mkdir(reportsDir, { recursive: true })` before writing the report, same pattern as `wikiDir` creation in compiler.ts. NOTE: lint reports go to `kb/reports/`, NOT to `raw/` or `wiki/`. This is a NEW directory for lint output specifically.
**Warning signs:** ENOENT error when writing lint report.

### Pitfall 6: Query --save uses safeWrite but target is inside raw/
**What goes wrong:** `safeWrite()` throws `RawBoundaryError` because the filed query result goes to `raw/{topic}/reports/`.
**Why it happens:** safeWrite() has a `assertNotRaw()` guard that rejects any write inside raw/.
**How to avoid:** For the `--save` flag, use `fs.writeFile()` directly (via `writeFileAtomic` for safety) instead of `safeWrite()`. The raw boundary protection is correct for agent operations but query filing is an intentional user-initiated write to raw/. Alternatively, the write could bypass the safety module entirely since the user explicitly requested it with `--save`.
**Warning signs:** RawBoundaryError when using `--save` flag.

### Pitfall 7: Orphan detection counting connections and _topic_index as orphans
**What goes wrong:** Lint reports `connections.md` and `_topic_index.md` as orphan pages.
**Why it happens:** These special pages may not be linked to from other wiki pages.
**How to avoid:** Exclude `connections` and files starting with `_` from orphan detection. They are infrastructure pages, not concept pages.
**Warning signs:** Every lint run reporting the same "orphan" pages.

## Code Examples

### Query Pipeline -- Context Layer Construction
```typescript
// Source: Derived from established patterns in compiler.ts and ingester.ts

// Layer 1: Topic index (~1% of content) -- ALWAYS included
const indexPath = path.join(kbRoot, 'index', `${topic}-index.md`);
const indexContent = await fs.readFile(indexPath, 'utf8');

// Layer 2: Wiki pages (~10-15% of content) -- ALWAYS included
const wikiDir = path.join(kbRoot, 'wiki', topic);
const wikiEntries = await fs.readdir(wikiDir);
const wikiPages: Array<{ name: string; content: string }> = [];
for (const file of wikiEntries.filter(f => f.endsWith('.md'))) {
  const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
  wikiPages.push({ name: file.replace(/\.md$/, ''), content });
}

// Layer 3: Raw sources (100% of content) -- included ONLY if budget allows
const rawDir = path.join(kbRoot, 'raw', topic);
const rawEntries = await fs.readdir(rawDir, { recursive: true });
const rawFiles = rawEntries.filter(f => typeof f === 'string' && f.endsWith('.md'));

const wikiTokens = estimateTokens(wikiPages.map(p => p.content).join('\n'));
const indexTokens = estimateTokens(indexContent);
const budgetRemaining = 180_000 - wikiTokens - indexTokens - 5_000; // 5K reserved for prompt + answer

// Include raw content if under budget, otherwise just paths
let rawContext: string;
if (budgetRemaining > 20_000) {
  // Include actual raw content (small topic)
  rawContext = '## Raw Sources\n\n';
  for (const file of rawFiles) {
    const content = await fs.readFile(path.join(rawDir, file as string), 'utf8');
    rawContext += `### ${file}\n\n${content}\n\n`;
  }
} else {
  // Include paths only (large topic)
  rawContext = '## Raw Source Files (paths only -- cite by path)\n\n';
  for (const file of rawFiles) {
    rawContext += `- raw/${topic}/${file}\n`;
  }
}
```

### Staleness Detection -- Deterministic Hash Comparison
```typescript
// Source: Derived from readState() in state.ts and hash creation in compiler.ts

import { createHash } from 'node:crypto';
import { readState } from './state.js';

interface StaleResult {
  sourcePath: string;
  affectedPages: string[];
  oldHash: string;
  newHash: string;
}

async function detectStaleness(
  kbRoot: string,
  topic: string,
): Promise<StaleResult[]> {
  const statePath = path.join(kbRoot, '.compile-state.json');
  const state = await readState(statePath);

  const topicState = state.topics[topic];
  if (!topicState) return []; // Never compiled -- everything is "fresh" (nothing to be stale)

  const staleResults: StaleResult[] = [];

  for (const [sourcePath, entry] of Object.entries(topicState.sources)) {
    const fullPath = path.join(kbRoot, sourcePath);
    let currentHash: string;
    try {
      const content = await fs.readFile(fullPath, 'utf8');
      currentHash = createHash('sha256').update(content).digest('hex');
    } catch {
      // Source file deleted -- wiki pages are definitely stale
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

  return staleResults;
}
```

### Orphan Detection -- Link Graph Traversal
```typescript
// Source: Derived from extractWikilinks() in link-validator.ts

import { extractWikilinks } from './link-validator.js';

interface OrphanResult {
  filename: string;
  hasOutboundLinks: boolean;
}

async function detectOrphans(
  kbRoot: string,
  topic: string,
): Promise<OrphanResult[]> {
  const wikiDir = path.join(kbRoot, 'wiki', topic);
  const entries = await fs.readdir(wikiDir);
  const mdFiles = entries.filter(f => f.endsWith('.md'));

  // Build inbound link map
  const inboundLinks = new Map<string, Set<string>>();
  const allPages = new Set<string>();

  for (const file of mdFiles) {
    const filename = file.replace(/\.md$/, '');
    // Skip infrastructure pages
    if (filename === 'connections' || filename.startsWith('_')) continue;
    allPages.add(filename);
    if (!inboundLinks.has(filename)) {
      inboundLinks.set(filename, new Set());
    }
  }

  // Scan all pages (including connections and index) for outbound links
  for (const file of mdFiles) {
    const filename = file.replace(/\.md$/, '');
    const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
    const links = extractWikilinks(content);

    for (const link of links) {
      // Normalize target to bare name for within-topic matching
      const target = path.basename(link.target);
      if (allPages.has(target) && target !== filename) {
        const existing = inboundLinks.get(target) ?? new Set();
        existing.add(filename);
        inboundLinks.set(target, existing);
      }
    }
  }

  // Also scan the topic index for inbound links
  try {
    const indexContent = await fs.readFile(
      path.join(kbRoot, 'index', `${topic}-index.md`), 'utf8',
    );
    const indexLinks = extractWikilinks(indexContent);
    for (const link of indexLinks) {
      const target = path.basename(link.target);
      if (allPages.has(target)) {
        const existing = inboundLinks.get(target) ?? new Set();
        existing.add('_topic_index');
        inboundLinks.set(target, existing);
      }
    }
  } catch { /* No index file */ }

  // Find orphans (pages with no inbound links from other concept pages)
  return [...allPages]
    .filter(page => {
      const inbound = inboundLinks.get(page);
      return !inbound || inbound.size === 0;
    })
    .map(filename => ({
      filename,
      hasOutboundLinks: true, // We only check inbound; outbound is informational
    }));
}
```

### Filing Query Result to raw/{topic}/reports/
```typescript
// Source: Derived from safeWrite pattern + CONTEXT.md decisions

import writeFileAtomic from 'write-file-atomic';

async function fileQueryResult(
  kbRoot: string,
  topic: string,
  question: string,
  answer: string,
): Promise<string> {
  const reportsDir = path.join(kbRoot, 'raw', topic, 'reports');
  await fs.mkdir(reportsDir, { recursive: true });

  const date = new Date().toISOString().split('T')[0];
  const slug = question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);

  const filename = `query-${date}-${slug}.md`;
  const filePath = path.join(reportsDir, filename);

  // source: query marker distinguishes from original sources
  const content = [
    '---',
    'source: query',
    `date: ${date}`,
    `question: "${question.replace(/"/g, '\\"')}"`,
    '---',
    '',
    `# Query: ${question}`,
    '',
    answer,
  ].join('\n');

  // Use writeFileAtomic directly -- NOT safeWrite (which blocks writes to raw/)
  await writeFileAtomic(filePath, content, { encoding: 'utf8' });

  return filePath;
}
```

### LogEntry Type Extension
```typescript
// Source: activity-log.ts modification needed

export interface LogEntry {
  operation: 'ingest' | 'compile' | 'query' | 'lint';
  topic: string;
  source?: string;    // only for ingest
  question?: string;  // only for query
  summary: string;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Vector DB / RAG for queries | Structured text + compression pyramid + wikilinks | Project architecture decision | No vector DB needed -- indexes and wiki structure provide retrieval |
| Separate lint tools per check | Unified `kb lint` with hybrid deterministic + LLM analysis | This phase | Single command, comprehensive report |
| Interactive chat for queries | Single-shot CLI command with layered context | User decision (CONTEXT.md) | Simpler implementation, fits subprocess pattern |

**No deprecated approaches apply** -- this is new functionality being added to an established codebase.

## Open Questions

1. **Raw source inclusion budget for queries**
   - What we know: Wiki pages are always included. Raw sources may be too large for context.
   - What's unclear: The exact token threshold for deciding "include raw content" vs "include paths only."
   - Recommendation: Use `estimateTokens()` to check. If total context (index + wiki + raw) is under 150K tokens, include raw content. Otherwise, include paths only. This matches the existing `BATCH_TOKEN_BUDGET = 180_000` but leaves headroom for the prompt template and answer.

2. **Lint report persistence location**
   - What we know: CONTEXT.md says `reports/{topic}-lint.md` for persistent review in Obsidian.
   - What's unclear: Whether `reports/` is at `kb/reports/` (alongside wiki/, index/, etc.) or somewhere else.
   - Recommendation: Create `kb/reports/` as a new top-level directory in the kb structure. It is NOT `raw/` (which is user-managed and sacred) and NOT `wiki/` (which is compilation output). Lint reports are diagnostic output that the user reads in Obsidian.

3. **How query log entries should include the question**
   - What we know: CONTEXT.md says "log the question and a brief summary of what was answered."
   - What's unclear: Whether to add a new field to LogEntry or encode it in the summary.
   - Recommendation: Add an optional `question` field to LogEntry and format the log line to include it: `- **2026-04-08 14:30** | \`query\` | topic: physics | question: "What causes fusion?"` followed by the summary on the next line.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.1.2 |
| Config file | `kb-tools/vitest.config.ts` |
| Quick run command | `cd kb-tools && npx vitest run` |
| Full suite command | `cd kb-tools && npx vitest run` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| QURY-01 | Query returns synthesized answer from layered context | integration | `cd kb-tools && npx vitest run tests/query.test.ts -t "queryTopic returns synthesized answer" -x` | Wave 0 |
| QURY-02 | Query prompt uses layered flow (verified by prompt content) | unit | `cd kb-tools && npx vitest run tests/query.test.ts -t "query prompt includes topic index" -x` | Wave 0 |
| QURY-03 | Query response includes sources consulted section | integration | `cd kb-tools && npx vitest run tests/query.test.ts -t "sources consulted" -x` | Wave 0 |
| QURY-04 | --save flag writes to raw/{topic}/reports/ | integration | `cd kb-tools && npx vitest run tests/query.test.ts -t "save flag writes" -x` | Wave 0 |
| HLTH-01 | Lint gap detection finds missing wiki coverage | integration | `cd kb-tools && npx vitest run tests/lint.test.ts -t "gap" -x` | Wave 0 |
| HLTH-02 | Lint staleness detection via hash comparison | unit | `cd kb-tools && npx vitest run tests/lint.test.ts -t "staleness" -x` | Wave 0 |
| HLTH-03 | Lint orphan detection via link graph | unit | `cd kb-tools && npx vitest run tests/lint.test.ts -t "orphan" -x` | Wave 0 |
| HLTH-04 | Lint suggests new questions and sources | integration | `cd kb-tools && npx vitest run tests/lint.test.ts -t "suggestions" -x` | Wave 0 |
| HLTH-05 | Lint schema review identifies convention drift | integration | `cd kb-tools && npx vitest run tests/lint.test.ts -t "schema review" -x` | Wave 0 |

### Sampling Rate
- **Per task commit:** `cd kb-tools && npx vitest run`
- **Per wave merge:** `cd kb-tools && npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `kb-tools/tests/query.test.ts` -- covers QURY-01, QURY-02, QURY-03, QURY-04
- [ ] `kb-tools/tests/lint.test.ts` -- covers HLTH-01, HLTH-02, HLTH-03, HLTH-04, HLTH-05

Both test files follow the established pattern from `ingest.test.ts`: mock `callClaudeRaw` via `vi.mock()`, create isolated temp directories with realistic vault contents, and verify pipeline outputs.

*(No framework install needed -- vitest 4.1.2 already configured and all 119 existing tests pass.)*

## Sources

### Primary (HIGH confidence)
- **Codebase inspection** -- read all relevant source files: `compiler.ts`, `ingester.ts`, `llm.ts`, `link-validator.ts`, `state.ts`, `activity-log.ts`, `prompt-loader.ts`, `token-counter.ts`, `safety.ts`, `vault.ts`, `config.ts`, `frontmatter.ts`, `change-detector.ts`, `index-generator.ts`, `types/index.ts`, `cli.ts`, all command handlers, both prompt templates, and test files
- **CONTEXT.md** -- Phase 4 user decisions and canonical references
- **REQUIREMENTS.md** -- QURY-01..04 and HLTH-01..05 requirement definitions
- **STATE.md** -- Project history and accumulated decisions from phases 1-3
- **Test suite** -- 13 test files, 119 tests, all passing (vitest 4.1.2)

### Secondary (MEDIUM confidence)
- None -- all findings are from direct codebase inspection

### Tertiary (LOW confidence)
- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new libraries needed; using exclusively existing dependencies
- Architecture: HIGH -- following established pipeline orchestrator pattern from compiler.ts and ingester.ts, verified by direct code inspection
- Pitfalls: HIGH -- all pitfalls identified from concrete code analysis (e.g., `assertNotRaw` in `safeWrite()`, `LogEntry` type union, `KB_DIRS` not including reports/)

**Research date:** 2026-04-08
**Valid until:** 2026-05-08 (stable -- all findings based on existing codebase, not external libraries)
