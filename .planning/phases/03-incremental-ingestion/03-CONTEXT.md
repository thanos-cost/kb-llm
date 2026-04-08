# Phase 3: Incremental Ingestion - Context

**Gathered:** 2026-04-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Ingest one source at a time into an existing wiki via `kb ingest <topic> <file>`. The LLM reads the full existing wiki + the new source, updates relevant pages with new information (preserving existing content), creates new pages when needed, and logs the operation to `log.md`. Compile remains available for bootstrapping from scratch.

</domain>

<decisions>
## Implementation Decisions

### Integration strategy
- LLM receives ALL existing wiki pages for the topic + the new source in a single call (same single-call pattern as compile)
- LLM returns full rewritten pages (same `===FILE===` output format as compile) but is explicitly prompted to preserve existing content structure — only extend, add sections, or integrate where the new source warrants it
- System diffs old vs. new page content after LLM returns — if any page changed >30% by line count, show a yellow inline warning: "nuclear-fission.md: 42% changed (heavy rewrite)"
- Heavy-change warning is informational only — pages are written regardless (non-blocking)
- New pages created when the source covers concepts not in the wiki and no existing page is a good fit
- Ingestion updates compile state with the new source's hash and contribution map

### Ingestion feedback
- After `kb ingest` completes, show a summary with per-page change descriptions
- Change summaries are LLM-generated — the LLM includes a brief changelog as part of its ingestion output (it already knows what it changed and why)
- Output format: list of updated pages (with 1-sentence description of what changed), list of new pages created, token summary
- Heavy-change warnings shown inline in yellow within the normal change list (not a separate section)

### Activity log
- `log.md` is an append-only markdown file at `kb/` root
- Entry format: structured markdown list items with timestamp, operation type, topic, source, and summary
- Example entry:
  ```
  - **2026-04-08 14:30** | `ingest` | topic: physics | source: neutron-paper.md
    Updated: nuclear-fission.md, created: neutron-cross-sections.md
  ```
- CLI generates the structured fields (timestamp, operation, topic, source) deterministically; the LLM-generated change summary is included as the description
- ALL operations logged — both `kb compile` and `kb ingest` write log entries (retroactively add logging to compile command)
- For compile, summary is simpler: "Compiled 12 sources into 8 pages"

### Contradiction handling
- When a new source contradicts existing wiki content, the LLM presents both views with citations — e.g., "Source A argues X causes Y, while Source B contends X causes Z"
- The wiki becomes a balanced synthesis, not a single narrative — the user decides what's authoritative
- No special contradiction call-out in CLI output — contradictions are handled silently within the wiki text
- Health check (Phase 4) will later detect contradictions as an audit feature

### Claude's Discretion
- Exact diff algorithm for the >30% change detection guardrail
- How to structure the ingestion prompt template (ordering of existing wiki vs. new source, instructions phrasing)
- Internal module structure for the ingest pipeline (separate module or extension of compiler.ts)
- How to efficiently read and diff existing wiki pages
- `log.md` header/preamble content (if any)
- Whether to include `log.md` in `kb init` structure creation

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements
- `.planning/REQUIREMENTS.md` — INGS-01..05 (ingestion), LOG-01..02 (activity log) are this phase's scope

### Phase 2 compilation pipeline (the foundation to build on)
- `kb-tools/src/lib/compiler.ts` — `compileTopic()` 12-stage pipeline, `parseFileOutput()` for ===FILE=== parsing, `batchSources()`, `scanDirectory()` — ingestion reuses much of this
- `kb-tools/src/lib/llm.ts` — `callClaudeRaw()` subprocess wrapper — same LLM call pattern for ingestion
- `kb-tools/src/lib/link-validator.ts` — `extractWikilinks()`, `validateLinks()` — reuse for ingestion output validation
- `kb-tools/src/lib/index-generator.ts` — `generateMasterIndex()` — regenerate after ingestion
- `kb-tools/src/lib/safety.ts` — `safeWrite()`, `safeDelete()` — all writes go through these
- `kb-tools/src/lib/state.ts` — `readState()`, `writeState()` — update compile state after ingestion

### Phase 1 foundation
- `kb-tools/src/cli.ts` — Commander entry point — register new `ingest` command
- `kb-tools/src/lib/config.ts` — `loadConfig()` — vault path resolution
- `kb-tools/src/lib/vault.ts` — `resolveKbRoot()`, `KB_DIRS` — may need to add log.md awareness

### Prior phase context
- `.planning/phases/02-core-compilation-pipeline/02-CONTEXT.md` — Compilation decisions: single LLM call, ===FILE=== output format, atomic writes, link validation
- `.planning/phases/02.1-personal-notes-integration-inserted/02.1-CONTEXT.md` — Notes are read during compilation, same applies during ingestion

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `compileTopic()` in compiler.ts: The 12-stage pipeline provides the template — ingestion follows a similar flow (read sources, call LLM, validate links, write pages, update state, update index)
- `parseFileOutput()`: Same ===FILE=== output format reusable for ingestion responses
- `readTopicNotes()`: Already reads personal notes for a topic — reuse during ingestion
- `callClaudeRaw()` in llm.ts: Same subprocess wrapper for ingestion LLM calls
- `safeWrite()` / `safeDelete()`: All page writes must go through these
- `readState()` / `writeState()`: Compile state tracking reusable for ingestion state

### Established Patterns
- Single LLM call per operation (ingestion continues this for full-wiki context)
- Atomic write with rollback on failure
- Link validation before writing to disk
- `===FILE===` / `===CONTENT===` output format for multi-page LLM responses
- Commander subcommand pattern for CLI registration
- Config-based vault path resolution

### Integration Points
- New `ingest` command registers in cli.ts alongside init, validate, compile, convert
- Ingest command reuses config loading, vault resolution, safety writes from existing modules
- Ingest updates compile state (same `.compile-state.json`) with new source hash
- Ingest regenerates master index after updating/creating pages
- Ingest appends to `kb/log.md` (new file — may need creation on first use)
- Compile command gains log.md append (retroactive addition)

</code_context>

<specifics>
## Specific Ideas

- The key design principle is **wiki stability** — existing content that the user has studied and finds valuable should not be disrupted by new ingestions. The LLM extends and adds, but doesn't restructure or rewrite what's already there.
- The >30% change guardrail exists as a safety net — if the preservation prompt isn't working well, the user will notice from the warnings and can investigate.
- Activity log gives the LLM temporal context in Phase 4 — when answering queries, the LLM can read log.md to understand how the wiki evolved and when information was added.
- `kb compile` is the "clean build" (start from scratch), `kb ingest` is the "incremental build" (add one source to existing). Both are valuable workflows.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 03-incremental-ingestion*
*Context gathered: 2026-04-08*
