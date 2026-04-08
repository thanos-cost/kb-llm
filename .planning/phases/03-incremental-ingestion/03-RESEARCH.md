# Phase 3: Incremental Ingestion - Research

**Researched:** 2026-04-08
**Domain:** CLI ingestion pipeline, LLM prompt engineering for content preservation, text diffing, append-only logging
**Confidence:** HIGH

## Summary

Phase 3 builds an incremental ingestion pipeline (`kb ingest <topic> <file>`) on top of the existing Phase 2 compilation infrastructure. The core challenge is not the pipeline itself -- most of the machinery (LLM calls, file parsing, link validation, atomic writes, state management, index generation) already exists in `compiler.ts`. The real challenge is **prompt engineering for content preservation**: the LLM must integrate new source material into existing wiki pages without disrupting content the user has already studied.

The implementation reuses ~80% of the compile pipeline. The new pieces are: (1) an ingestion-specific prompt template that instructs the LLM to preserve existing content structure, (2) a change detection system that compares old vs. new page content and warns when changes exceed 30%, (3) an LLM-generated changelog included in the ingestion output, (4) an append-only `log.md` file at the kb root, and (5) retroactive logging added to the compile command.

**Primary recommendation:** Build `ingestTopic()` as a new function in a dedicated `ingester.ts` module that imports shared utilities from `compiler.ts`. Do not extend `compileTopic()` with conditional branches -- the two operations have different input shapes (single source vs. all sources), different prompts (preserve vs. create), and different output requirements (changelog vs. none). Extract shared code into reusable functions rather than coupling the two pipelines.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- LLM receives ALL existing wiki pages for the topic + the new source in a single call (same single-call pattern as compile)
- LLM returns full rewritten pages (same `===FILE===` output format as compile) but is explicitly prompted to preserve existing content structure -- only extend, add sections, or integrate where the new source warrants it
- System diffs old vs. new page content after LLM returns -- if any page changed >30% by line count, show a yellow inline warning: "nuclear-fission.md: 42% changed (heavy rewrite)"
- Heavy-change warning is informational only -- pages are written regardless (non-blocking)
- New pages created when the source covers concepts not in the wiki and no existing page is a good fit
- Ingestion updates compile state with the new source's hash and contribution map
- After `kb ingest` completes, show a summary with per-page change descriptions
- Change summaries are LLM-generated -- the LLM includes a brief changelog as part of its ingestion output
- Output format: list of updated pages (with 1-sentence description of what changed), list of new pages created, token summary
- Heavy-change warnings shown inline in yellow within the normal change list (not a separate section)
- `log.md` is an append-only markdown file at `kb/` root
- Entry format: structured markdown list items with timestamp, operation type, topic, source, and summary
- CLI generates the structured fields (timestamp, operation, topic, source) deterministically; the LLM-generated change summary is included as the description
- ALL operations logged -- both `kb compile` and `kb ingest` write log entries (retroactively add logging to compile command)
- For compile, summary is simpler: "Compiled 12 sources into 8 pages"
- When a new source contradicts existing wiki content, the LLM presents both views with citations
- No special contradiction call-out in CLI output -- contradictions are handled silently within the wiki text

### Claude's Discretion
- Exact diff algorithm for the >30% change detection guardrail
- How to structure the ingestion prompt template (ordering of existing wiki vs. new source, instructions phrasing)
- Internal module structure for the ingest pipeline (separate module or extension of compiler.ts)
- How to efficiently read and diff existing wiki pages
- `log.md` header/preamble content (if any)
- Whether to include `log.md` in `kb init` structure creation

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INGS-01 | User can run `kb ingest <topic> <file>` to process a single new raw source into the existing wiki | New Commander subcommand + `ingestTopic()` function; follows established CLI registration pattern in `cli.ts` |
| INGS-02 | Ingestion reads existing wiki pages, reads new source, and updates relevant pages with new information (integrating, not appending) | Ingestion prompt template instructs LLM to preserve structure and integrate; same `===FILE===` output format; >30% change guardrail catches preservation failures |
| INGS-03 | Ingestion creates new wiki pages when source covers concepts not yet in wiki | LLM prompt explicitly instructs creation of new pages; same page parsing and write pipeline as compile |
| INGS-04 | Ingestion preserves paragraph-level source citations -- new claims cite the new source | Ingestion prompt template carries forward same citation rules from compile.md; new source gets same anchor/section citation treatment |
| INGS-05 | `kb compile` remains available for bootstrapping while `kb ingest` is the primary ongoing workflow | Compile is untouched except for log.md append; ingest is a separate command and module |
| LOG-01 | `log.md` at kb/ root is an append-only chronological record of all operations with timestamps | New `activity-log.ts` module with `appendLogEntry()` function; append-only via `fs.appendFile` |
| LOG-02 | Each log entry includes operation type, topic, source/query, and brief summary | Structured entry format with deterministic CLI fields + LLM-generated summary |
</phase_requirements>

## Standard Stack

### Core (already installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| commander | 14.0.3 | CLI subcommand registration | Already used; `ingest` command follows same pattern as `compile` |
| picocolors | 1.1.1 | Terminal coloring (yellow warnings) | Already used throughout; yellow for heavy-change warnings |
| gray-matter | 4.0.3 | YAML frontmatter parse/stringify | Already used for wiki page frontmatter |
| write-file-atomic | 7.0.1 | Atomic file writes | Already used in `safeWrite()` |
| zod | 4.3.6 | Schema validation | Already used for state, config, frontmatter |

### New Dependency
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| diff | 8.0.4 | Line-by-line text comparison | >30% change detection guardrail; `diffLines()` returns changed/added/removed line counts |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `diff` library | Manual line split + count differences | `diff` gives accurate edit-distance-based line counts; manual approach would double-count reordered lines |
| `diff` library | No library, just compare line counts | Wouldn't catch rewrites that maintain line count but change content |

**Installation:**
```bash
cd kb-tools && npm install diff && npm install -D @types/diff
```

**Version verification:** `diff@8.0.4` confirmed via npm registry 2026-04-08. Types at `@types/diff` provide TypeScript definitions.

## Architecture Patterns

### Recommended Project Structure
```
kb-tools/src/
  commands/
    ingest.ts          # New: CLI handler for `kb ingest`
  lib/
    ingester.ts        # New: Core ingestion pipeline
    activity-log.ts    # New: Append-only log.md management
    change-detector.ts # New: Line diff and >30% change detection
    compiler.ts        # Modified: Add log.md append after compile
  prompts/
    ingest.md          # New: Ingestion prompt template
```

### Pattern 1: Ingestion Pipeline as Parallel to Compilation
**What:** `ingestTopic()` follows the same stage-based pattern as `compileTopic()` but with different inputs and a preservation-first prompt.
**When to use:** This is the only pattern -- ingestion and compilation are sibling operations sharing infrastructure.
**Structure:**
```
ingestTopic() stages:
  1. Resolve vault, verify topic exists in wiki/
  2. Read existing wiki pages for topic (content + frontmatter)
  3. Read the single new source file
  4. Read personal notes for topic (reuse readTopicNotes)
  5. Check context limits (existing wiki + new source + notes)
  6. Load ingestion prompt template
  7. Build vault file map (reuse scanDirectory)
  8. Construct full prompt (existing pages + new source + notes + vault files)
  9. Call LLM (reuse callClaudeRaw)
  10. Parse output (reuse parseFileOutput) + extract changelog
  11. Diff old vs. new pages, compute change percentages
  12. Validate links (reuse extractWikilinks + validateLinks)
  13. Write pages atomically (reuse safeWrite with rollback)
  14. Update compile state with new source hash
  15. Regenerate master index (reuse generateMasterIndex)
  16. Append to log.md
  17. Display summary with per-page changes and warnings
```

### Pattern 2: LLM Changelog as Structured Output Section
**What:** The LLM includes a `===CHANGELOG===` section at the end of its output (after all `===FILE===` blocks) with per-page change descriptions. This is parsed separately from the page content.
**When to use:** For every ingestion call. The changelog gives the user meaningful descriptions of what changed and why, which the CLI cannot compute (it only sees the diff, not the intent).
**Example format in LLM output:**
```
===FILE===
filename: nuclear-fission
...
===CONTENT===
...
===FILE===
filename: neutron-cross-sections
...
===CONTENT===
...
===CHANGELOG===
nuclear-fission: Added neutron energy spectrum section from new source; strengthened chain reaction explanation with cross-section data
neutron-cross-sections: New page -- covers thermal vs. fast neutron cross-sections, a concept not previously in the wiki
```

### Pattern 3: Change Detection via Line Diff
**What:** After the LLM returns updated pages, compare each page's old content (from disk) against the new content. Use `diff.diffLines()` to count changed/added/removed lines, compute percentage, and flag pages exceeding 30%.
**When to use:** For every page that existed before ingestion (new pages are 100% new by definition -- no warning needed).
**Example:**
```typescript
import { diffLines } from 'diff';

interface ChangeResult {
  filename: string;
  isNew: boolean;
  changePercent: number;  // 0-100
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
}

function computeChangePercent(oldContent: string, newContent: string): number {
  const changes = diffLines(oldContent, newContent);
  let changed = 0;
  let total = 0;
  for (const part of changes) {
    const lines = part.count ?? 0;
    total += lines;
    if (part.added || part.removed) {
      changed += lines;
    }
  }
  return total === 0 ? 0 : Math.round((changed / total) * 100);
}
```

### Pattern 4: Append-Only Activity Log
**What:** `log.md` uses `fs.appendFile` -- never read-modify-write. Each entry is a self-contained markdown list item with deterministic fields (timestamp, operation, topic) and an LLM-generated summary.
**When to use:** After every successful `kb ingest` and `kb compile` operation.
**Example:**
```typescript
async function appendLogEntry(
  kbRoot: string,
  entry: {
    operation: 'ingest' | 'compile';
    topic: string;
    source?: string;
    summary: string;
  }
): Promise<void> {
  const logPath = path.join(kbRoot, 'log.md');
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 16);

  // Ensure log.md exists with header on first use
  try {
    await fs.access(logPath);
  } catch {
    await fs.writeFile(logPath, '# Activity Log\n\n');
  }

  const sourceField = entry.source ? ` | source: ${entry.source}` : '';
  const line = `- **${timestamp}** | \`${entry.operation}\` | topic: ${entry.topic}${sourceField}\n  ${entry.summary}\n`;

  await fs.appendFile(logPath, line);
}
```

### Anti-Patterns to Avoid
- **Extending `compileTopic()` with if/else branches for ingestion:** The two operations have fundamentally different input shapes. Compile takes all sources; ingest takes existing wiki + one source. Branching within the same function creates coupling that makes both harder to maintain.
- **Re-reading the entire wiki directory for every page comparison:** Read all existing wiki pages once at the start, store in a Map, then compare against LLM output. Don't re-read from disk during the diff phase.
- **Using `log.md` as read-modify-write:** Always append. Reading the entire log to modify it risks race conditions and grows linearly slower as the log accumulates entries.
- **Stripping frontmatter before sending existing pages to LLM:** The LLM needs to see the full page content including structure. However, frontmatter itself should be stripped since the CLI handles frontmatter generation (same as compile).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Line-by-line text diffing | Custom line comparison | `diff.diffLines()` | Edit-distance algorithm handles insertions, deletions, and moves correctly; naive line-by-line comparison double-counts reordered content |
| Atomic file writes | Manual temp-file-then-rename | `write-file-atomic` (via `safeWrite()`) | Already in the codebase; handles edge cases like cross-device moves |
| YAML frontmatter | Manual string construction | `gray-matter` (via `stringifyFrontmatter()`) | Already in the codebase; handles quoting, escaping |
| ===FILE=== parsing | New parser | `parseFileOutput()` from `compiler.ts` | Already battle-tested; handles all edge cases |
| Token estimation | New counter | `estimateTokens()` from `token-counter.ts` | Already calibrated for this use case |

**Key insight:** The compile pipeline already solved all the hard infrastructure problems. Ingestion's unique value is in the prompt template (preserving content) and the change detection (the safety net). Everything else is reuse.

## Common Pitfalls

### Pitfall 1: LLM Rewrites Everything Despite Preservation Instructions
**What goes wrong:** The LLM receives existing wiki pages + a new source and rewrites pages from scratch instead of making targeted updates. This defeats the purpose of incremental ingestion -- the user loses the stable structure they've been studying.
**Why it happens:** LLMs are trained to be helpful and comprehensive. Given source material, they want to produce the "best" output, which often means rewriting. Preservation requires explicit, repeated instructions.
**How to avoid:** The ingestion prompt must: (1) lead with "PRESERVE existing content" as the primary instruction, (2) provide the existing pages FIRST (before the new source) so the LLM anchors on the current structure, (3) explicitly list what operations are allowed (add sections, extend paragraphs, add citations) vs. forbidden (restructure, reorder, rewrite existing paragraphs), (4) the >30% change guardrail catches failures.
**Warning signs:** Multiple pages showing >30% change warnings on a single ingestion. If this happens consistently, the prompt needs tuning.

### Pitfall 2: Changelog Extraction Breaks Page Parsing
**What goes wrong:** If the changelog is embedded using the same `===FILE===` format, `parseFileOutput()` might try to parse it as a page. If it uses a different format, the parser needs modification.
**Why it happens:** Adding a new output section to an established format requires careful separator design.
**How to avoid:** Use a distinct separator (`===CHANGELOG===`) that `parseFileOutput()` will not match. Parse the changelog separately by splitting on `===CHANGELOG===` before calling `parseFileOutput()` on the page content.

### Pitfall 3: Frontmatter Included in Diff Percentage
**What goes wrong:** If you diff the full file content (including YAML frontmatter), the frontmatter changes (updated date, new raw_sources entry) inflate the change percentage, triggering false-positive heavy-change warnings.
**Why it happens:** Frontmatter is regenerated by the CLI every time, so it always "changes."
**How to avoid:** Strip frontmatter from both old and new content before computing the diff. Use `gray-matter` to parse and extract body content only.

### Pitfall 4: New Pages Flagged as Heavy Rewrites
**What goes wrong:** A brand new page is 100% "changed" (from empty to full content), triggering the >30% warning when it shouldn't.
**Why it happens:** The diff has no old content to compare against.
**How to avoid:** Track which pages are new (filename not in existing wiki pages). Skip the change percentage check for new pages entirely. Display them in a separate "New pages" section of the summary.

### Pitfall 5: log.md Race Condition on Concurrent Operations
**What goes wrong:** If two `kb ingest` commands run simultaneously, their `fs.appendFile` calls could interleave.
**Why it happens:** `fs.appendFile` is not atomically guaranteed across processes on all platforms.
**How to avoid:** This is a minor concern for a personal CLI tool (user unlikely to run concurrent operations). Accept the risk. If it becomes an issue later, use file locking (`proper-lockfile`). Do not over-engineer.

### Pitfall 6: State Update Overwrites Existing Sources
**What goes wrong:** Ingestion updates `.compile-state.json` for the topic but accidentally replaces the entire topic entry (losing previously compiled source hashes).
**Why it happens:** `compileTopic()` sets `state.topics[topic]` as a fresh object, overwriting whatever was there.
**How to avoid:** Ingestion must MERGE the new source into the existing topic state, not replace it. Read current state, add/update only the new source's hash entry, preserve all existing source entries.

## Code Examples

### Example 1: Reading Existing Wiki Pages for a Topic
```typescript
// Source: Pattern derived from compiler.ts scanDirectory + fs.readdir
async function readExistingWikiPages(
  kbRoot: string,
  topic: string,
): Promise<Map<string, { frontmatter: Frontmatter; body: string }>> {
  const wikiDir = path.join(kbRoot, 'wiki', topic);
  const pages = new Map();

  try {
    const entries = await fs.readdir(wikiDir);
    const mdFiles = entries.filter(f => f.endsWith('.md'));

    for (const file of mdFiles) {
      const content = await fs.readFile(path.join(wikiDir, file), 'utf8');
      const parsed = parseFrontmatter(content);
      const filename = file.replace(/\.md$/, '');

      if (parsed.success) {
        pages.set(filename, {
          frontmatter: parsed.data,
          body: content.replace(/^---[\s\S]*?---\n*/, ''), // Strip frontmatter
        });
      }
    }
  } catch {
    // No wiki directory for this topic -- that's fine, means first ingestion
  }

  return pages;
}
```

### Example 2: Ingestion Prompt Construction
```typescript
// Source: Pattern derived from compiler.ts prompt construction
function buildIngestPrompt(
  topic: string,
  existingPages: Map<string, { body: string }>,
  newSource: { relativePath: string; content: string },
  notes: PersonalNote[],
  vaultFiles: Set<string>,
  promptTemplate: string,
): string {
  let prompt = promptTemplate;

  // Existing pages FIRST -- anchor the LLM on current structure
  prompt += `\n\n## Topic\n\n${topic}\n`;
  prompt += '\n## Existing Wiki Pages (PRESERVE THESE)\n\n';
  for (const [filename, page] of existingPages) {
    prompt += `### Page: ${filename}\n\n${page.body}\n\n`;
  }

  // New source SECOND -- the material to integrate
  prompt += '\n## New Source to Integrate\n\n';
  prompt += `### File: ${newSource.relativePath}\n\n${newSource.content}\n\n`;

  // Notes context (if any)
  if (notes.length > 0) {
    prompt += '## Personal Notes (Read-Only Context)\n\n';
    for (const note of notes) {
      prompt += `### Note: ${note.relativePath}\n\n${note.content}\n\n`;
    }
  }

  // Vault files for link validation
  prompt += '## Existing Vault Files\n\n';
  for (const file of vaultFiles) {
    prompt += `${file}\n`;
  }

  return prompt;
}
```

### Example 3: Change Detection with diff Library
```typescript
// Source: diff npm package API (https://github.com/kpdecker/jsdiff)
import { diffLines } from 'diff';

interface PageChange {
  filename: string;
  isNew: boolean;
  changePercent: number;
  changelog: string;  // LLM-generated description
}

function detectChanges(
  oldPages: Map<string, { body: string }>,
  newPages: Array<{ filename: string; content: string }>,
  changelogEntries: Map<string, string>,
): PageChange[] {
  return newPages.map(page => {
    const old = oldPages.get(page.filename);

    if (!old) {
      return {
        filename: page.filename,
        isNew: true,
        changePercent: 100,
        changelog: changelogEntries.get(page.filename) ?? 'New page',
      };
    }

    const changes = diffLines(old.body.trim(), page.content.trim());
    let changedLines = 0;
    let totalLines = 0;

    for (const part of changes) {
      const lines = part.count ?? 0;
      totalLines += lines;
      if (part.added || part.removed) {
        changedLines += lines;
      }
    }

    return {
      filename: page.filename,
      isNew: false,
      changePercent: totalLines === 0 ? 0 : Math.round((changedLines / totalLines) * 100),
      changelog: changelogEntries.get(page.filename) ?? 'Updated',
    };
  });
}
```

### Example 4: Ingestion Summary Display
```typescript
// Source: Pattern derived from compile command output + CONTEXT.md decisions
import pc from 'picocolors';

function displayIngestSummary(
  changes: PageChange[],
  tokenSummary: string,
): void {
  const updated = changes.filter(c => !c.isNew);
  const created = changes.filter(c => c.isNew);

  if (updated.length > 0) {
    console.log('\nUpdated pages:');
    for (const page of updated) {
      const warning = page.changePercent > 30
        ? pc.yellow(` (${page.changePercent}% changed -- heavy rewrite)`)
        : '';
      console.log(`  ${page.filename}.md: ${page.changelog}${warning}`);
    }
  }

  if (created.length > 0) {
    console.log('\nNew pages:');
    for (const page of created) {
      console.log(`  ${page.filename}.md: ${page.changelog}`);
    }
  }

  console.log('');
  console.log(tokenSummary);
}
```

### Example 5: State Merge for Ingestion
```typescript
// Source: Pattern derived from compiler.ts state update (Stage 10)
async function updateStateForIngestion(
  statePath: string,
  topic: string,
  source: { relativePath: string; content: string },
  outputPages: Array<{ filename: string }>,
  promptTemplate: string,
  promptName: string,
): Promise<void> {
  const state = await readState(statePath);

  // MERGE into existing topic state (don't replace)
  if (!state.topics[topic]) {
    state.topics[topic] = { sources: {}, prompt_hash: {} };
  }

  const hash = createHash('sha256').update(source.content).digest('hex');
  state.topics[topic].sources[source.relativePath] = {
    hash,
    compiled_at: new Date().toISOString(),
    contributed_to: outputPages.map(p => p.filename),
  };

  const promptHash = createHash('sha256').update(promptTemplate).digest('hex');
  state.topics[topic].prompt_hash[promptName] = promptHash;

  state.last_compile = new Date().toISOString();

  await writeState(statePath, state);
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Full recompilation on every new source | Incremental ingestion preserving existing content | This phase | Users can add sources one at a time without destabilizing the wiki |
| No activity tracking | Append-only log.md | This phase | LLM gains temporal context about wiki evolution (used in Phase 4 queries) |
| Compile only workflow | Compile for bootstrapping, ingest for ongoing | This phase | Two complementary workflows: batch start + incremental growth |

## Open Questions

1. **Optimal prompt ordering for preservation**
   - What we know: Placing existing pages before new source should anchor the LLM on current structure. The compile prompt (in `compile.md`) provides a proven template for citation rules and output format.
   - What's unclear: Whether the LLM will reliably preserve content with just prompt instructions, or whether more aggressive strategies are needed (e.g., explicitly marking unchanged paragraphs, providing diff instructions).
   - Recommendation: Start with the straightforward approach (existing pages first, clear preservation instructions). The >30% guardrail will surface failures. Tune the prompt based on real-world results.

2. **Changelog format robustness**
   - What we know: Using `===CHANGELOG===` separator keeps it distinct from `===FILE===` blocks.
   - What's unclear: Whether the LLM will reliably produce the changelog section with the right format, or whether it will sometimes omit it or format it differently.
   - Recommendation: Parse changelog gracefully -- if the section is missing or malformed, generate generic descriptions from the diff data (e.g., "Updated (35% changed)"). Don't fail the entire ingestion because of a missing changelog.

3. **Whether to include log.md in `kb init`**
   - What we know: `log.md` is auto-created on first use via the appendLogEntry function. Including it in `kb init` would give users visibility that the file exists.
   - What's unclear: Whether having an empty `log.md` after init is confusing (no entries yet) or helpful (user knows it exists).
   - Recommendation: Create `log.md` with just a header during `kb init`. It's a minor addition and makes the system feel complete. Update `initCommand` and the README.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.1.2 |
| Config file | `kb-tools/vitest.config.ts` |
| Quick run command | `cd kb-tools && npx vitest run --reporter=verbose` |
| Full suite command | `cd kb-tools && npx vitest run` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INGS-01 | `kb ingest <topic> <file>` processes a single source | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "ingestTopic creates/updates wiki pages" -x` | No -- Wave 0 |
| INGS-02 | Ingestion updates existing pages (integrating, not appending) | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "updates existing pages" -x` | No -- Wave 0 |
| INGS-03 | Ingestion creates new wiki pages for new concepts | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "creates new pages" -x` | No -- Wave 0 |
| INGS-04 | Source citations preserved with paragraph-level precision | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "citations" -x` | No -- Wave 0 |
| INGS-05 | `kb compile` remains available alongside `kb ingest` | integration | `cd kb-tools && npx vitest run tests/compile.test.ts -x` | Yes (existing) |
| LOG-01 | `log.md` is append-only with timestamps | unit | `cd kb-tools && npx vitest run tests/activity-log.test.ts -t "append" -x` | No -- Wave 0 |
| LOG-02 | Log entries include operation type, topic, source, summary | unit | `cd kb-tools && npx vitest run tests/activity-log.test.ts -t "entry format" -x` | No -- Wave 0 |

### Supplementary Tests
| Behavior | Test Type | Automated Command | File Exists? |
|----------|-----------|-------------------|-------------|
| >30% change detection flags heavy rewrites | unit | `cd kb-tools && npx vitest run tests/change-detector.test.ts -x` | No -- Wave 0 |
| State merge preserves existing source hashes | unit | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "state merge" -x` | No -- Wave 0 |
| Changelog parsing handles missing/malformed sections | unit | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "changelog" -x` | No -- Wave 0 |

### Sampling Rate
- **Per task commit:** `cd kb-tools && npx vitest run --reporter=verbose`
- **Per wave merge:** `cd kb-tools && npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `kb-tools/tests/ingest.test.ts` -- covers INGS-01, INGS-02, INGS-03, INGS-04 (integration tests with mocked LLM, same pattern as `compile.test.ts`)
- [ ] `kb-tools/tests/activity-log.test.ts` -- covers LOG-01, LOG-02
- [ ] `kb-tools/tests/change-detector.test.ts` -- covers >30% change detection guardrail
- [ ] `npm install diff @types/diff` -- new dependency for line diffing

## Sources

### Primary (HIGH confidence)
- Project codebase: `compiler.ts`, `llm.ts`, `safety.ts`, `state.ts`, `vault.ts`, `cli.ts`, `init.ts` -- full read of all modules that ingestion builds on
- Project codebase: `compile.test.ts` -- test patterns for mocking LLM and testing pipeline integration
- Project codebase: `types/index.ts` -- CompileState schema that ingestion must extend
- Project codebase: `prompts/compile.md` -- prompt template format that ingestion prompt must follow
- CONTEXT.md: All implementation decisions locked by user

### Secondary (MEDIUM confidence)
- [diff npm package](https://www.npmjs.com/package/diff) -- v8.0.4 confirmed, `diffLines()` API for line-by-line comparison
- [jsdiff GitHub](https://github.com/kpdecker/jsdiff) -- API documentation and usage patterns

### Tertiary (LOW confidence)
- None -- all findings verified against codebase or package registry

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already in use except `diff` which is verified on npm
- Architecture: HIGH -- pattern directly extends existing `compileTopic()` pipeline with established conventions
- Pitfalls: HIGH -- derived from direct analysis of the existing codebase and LLM behavior patterns
- Prompt engineering: MEDIUM -- preservation effectiveness requires empirical tuning; the >30% guardrail provides a safety net

**Research date:** 2026-04-08
**Valid until:** 2026-05-08 (stable -- no fast-moving dependencies)
