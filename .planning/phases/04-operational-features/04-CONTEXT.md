# Phase 4: Operational Features - Context

**Gathered:** 2026-04-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Two new CLI commands that make the knowledge base useful day-to-day: `kb query` for asking questions and getting synthesized answers from the wiki (with optional filing back into the knowledge base), and `kb lint` for auditing wiki quality (gaps, staleness, orphans, contradictions, schema review). Both follow the established single-LLM-call subprocess pattern and log operations to `log.md`.

</domain>

<decisions>
## Implementation Decisions

### Query interaction model
- Single-shot CLI command: `kb query <topic> "<question>"` — same subprocess pattern as compile and ingest
- LLM receives the query prompt template + topic index, then drills into wiki pages and raw sources as needed (layered flow: index first, drill down only when needed)
- Output: Markdown answer printed to terminal with a "Sources consulted" section citing which wiki pages and raw sources were used
- Every query operation logged to `log.md` via `appendLogEntry()` with the question and a brief summary of what was answered
- New prompt template: `query.md` created by `kb init`, loaded by `loadPrompt()`

### Query result filing
- `--save` flag writes the query result to `raw/{topic}/reports/` as a timestamped markdown file (e.g., `query-2026-04-08-what-causes-fusion.md`)
- Filed results are automatically picked up on next compile or ingest (Phase 2 decision: compiler reads all files in `raw/{topic}/` recursively)
- Without `--save`, result is terminal-only — ephemeral
- Filed results get `source: query` marker so the wiki can distinguish query-derived knowledge from original sources

### Lint report format
- `kb lint <topic>` outputs structured markdown to terminal with clear sections
- Report sections:
  1. **Gaps** — concepts mentioned in raw sources but missing from wiki (HLTH-01)
  2. **Staleness** — wiki pages compiled from sources that have since changed (HLTH-02, uses compile state hashes)
  3. **Orphans & missing links** — pages with no inbound links, missing cross-references, contradictions (HLTH-03)
  4. **Suggestions** — new questions to investigate and new sources to look for (HLTH-04)
  5. **Schema review** — README.md and prompt template quality against actual wiki growth (HLTH-05)
- Report also saved to `reports/{topic}-lint.md` for persistent review in Obsidian
- LLM-powered analysis for gaps, suggestions, and schema review (reads the actual content); staleness and orphan detection are deterministic (hash comparison, link graph traversal)
- Lint operation logged to `log.md`

### Schema review approach
- Included as a section within `kb lint` output, not a separate command
- LLM reads: README.md, prompt templates, sample of compiled wiki pages, and the topic index
- Identifies: convention drift (README says X but wiki does Y), prompt improvement opportunities, missing instructions for observed patterns
- Output: concrete suggestions like "Add convention for handling contradictions" or "Compile prompt could benefit from explicit citation format instructions"

### Claude's Discretion
- Exact query prompt template content and layered drill-down instructions
- How to detect "concepts in raw but missing from wiki" for gap analysis (LLM comparison vs deterministic extraction)
- Lint report markdown formatting and section ordering
- How to identify contradictions (LLM semantic analysis)
- Query result filename format and content structure
- Error handling for queries on topics with no compiled wiki

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements
- `.planning/REQUIREMENTS.md` -- QURY-01..04 (query flow), HLTH-01..05 (health checks) are this phase's scope

### Phase 2 compilation pipeline (foundation for query and lint)
- `kb-tools/src/lib/compiler.ts` -- `compileTopic()` pipeline pattern, `parseFileOutput()`, `scanDirectory()`, `readTopicNotes()` -- query and lint reuse these for reading wiki content
- `kb-tools/src/lib/llm.ts` -- `callClaudeRaw()` and `callClaude()` with `parseStructuredOutput()` -- same LLM call pattern for query and lint
- `kb-tools/src/lib/link-validator.ts` -- `extractWikilinks()`, `validateLinks()` -- reuse for orphan/missing link detection in lint
- `kb-tools/src/lib/index-generator.ts` -- `generateMasterIndex()`, `TopicSummary` -- query reads indexes as entry point
- `kb-tools/src/lib/state.ts` -- `readState()` -- lint uses compile state hashes for staleness detection
- `kb-tools/src/lib/prompt-loader.ts` -- `loadPrompt()` -- loads query.md and lint.md prompt templates
- `kb-tools/src/lib/token-counter.ts` -- `estimateTokens()` -- query needs context budget management

### Phase 3 ingestion (activity log integration)
- `kb-tools/src/lib/activity-log.ts` -- `appendLogEntry()` -- query and lint operations log here
- `kb-tools/src/lib/ingester.ts` -- `ingestTopic()` pipeline pattern reference

### Phase 1 foundation
- `kb-tools/src/cli.ts` -- Commander entry point -- register `query` and `lint` commands
- `kb-tools/src/lib/config.ts` -- `loadConfig()` -- vault path resolution
- `kb-tools/src/lib/safety.ts` -- `safeWrite()` -- write lint reports and filed query results
- `kb-tools/src/lib/vault.ts` -- `resolveKbRoot()`, `KB_DIRS` -- directory structure

### Prior phase context
- `.planning/phases/02-core-compilation-pipeline/02-CONTEXT.md` -- Compilation decisions: single LLM call, prompt templates, compression pyramid, report feedback loop
- `.planning/phases/03-incremental-ingestion/03-CONTEXT.md` -- Ingestion decisions: activity logging, change detection patterns

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `callClaudeRaw()` / `callClaude()`: LLM subprocess wrapper for query and lint LLM calls
- `parseStructuredOutput()`: For structured lint results (JSON schema validation)
- `loadPrompt()`: Load query.md and lint.md prompt templates from `prompts/`
- `scanDirectory()`: Read wiki pages for a topic (used by query to build context)
- `readTopicNotes()`: Include personal notes in query context
- `extractWikilinks()` / `validateLinks()`: Orphan detection and link graph traversal for lint
- `readState()`: Access compile state hashes for staleness detection
- `appendLogEntry()`: Log query and lint operations
- `safeWrite()`: Write lint reports and filed query results
- `estimateTokens()`: Context budget management for query prompts
- `stringifyFrontmatter()` / `parseFrontmatter()`: Frontmatter handling for filed query results

### Established Patterns
- Single LLM call per operation via `callClaudeRaw()` with prompt piped via stdin
- Commander subcommand pattern for CLI registration
- Config-based vault path resolution via `loadConfig()`
- Prompt templates as plain markdown files in `prompts/`
- Activity logging after every operation
- Atomic writes via `safeWrite()` for all file output

### Integration Points
- `query` and `lint` commands register in `cli.ts` alongside init, validate, compile, ingest
- Query reads topic index as entry point (compression pyramid top-down flow)
- Query `--save` writes to `raw/{topic}/reports/` (recognized source directory)
- Lint reads compile state for staleness, link graph for orphans
- Both commands log to `log.md`
- `kb init` creates query.md and lint.md prompt templates

</code_context>

<specifics>
## Specific Ideas

- The compression pyramid is the core query strategy: start at indexes (~1% of content), drill into wiki pages only for relevant concepts, go to raw sources only when wiki coverage is insufficient. This keeps token costs low.
- Activity log (`log.md`) gives the LLM temporal context during queries -- it can understand when information was added and how the wiki evolved.
- Lint should feel like `eslint` for knowledge -- run it, see what's wrong, get actionable suggestions. Not a vague quality assessment.
- Query result filing creates a feedback loop: ask a question, get a synthesized answer, file it back, and on next compile the answer's insights are integrated into the wiki. Explorations compound.
- Schema review (HLTH-05) is the meta-quality check: are the prompts and conventions actually working well, or has the wiki outgrown them?

</specifics>

<deferred>
## Deferred Ideas

- Learning view compilation (mentioned in Phase 2 context as future work) -- could be a separate phase or v2 feature
- `kb compile --all` for bulk compilation across all topics
- `--dry-run` flag for previewing operations
- Sub-topic splitting for large topics (SCAL-01)
- Cross-topic dependency tracking (SCAL-03)

</deferred>

---

*Phase: 04-operational-features*
*Context gathered: 2026-04-08*
