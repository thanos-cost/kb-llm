# Roadmap: LLM Knowledge Base System

## Overview

This roadmap delivers a personal knowledge base where raw sources go in and a structured, interlinked wiki comes out -- and keeps getting richer over time. The build progresses from vault scaffolding and schema contracts (Phase 1), through batch compilation for bootstrapping topics (Phase 2), to incremental ingestion that grows the wiki one source at a time (Phase 3), and finally the operational features that make the knowledge base useful day-to-day -- querying, health checks, and wiki linting (Phase 4).

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation and Safety** - Vault scaffolding, frontmatter schema, compile state format, raw source protection guarantees (completed 2026-04-04)
- [x] **Phase 2: Core Compilation Pipeline** - End-to-end compilation of raw sources into validated, interlinked wiki pages with indexes (completed 2026-04-07)
- [x] **Phase 2.1: Personal Notes Integration** [INSERTED] - Protected personal notes that coexist with wiki content, visible to the LLM but never modified by it (completed 2026-04-08)
- [x] **Phase 3: Incremental Ingestion** - Ingest one source at a time, updating existing wiki pages and growing the wiki organically, with activity logging (completed 2026-04-08)
- [x] **Phase 4: Operational Features** - Query flow, health checks (lint), and wiki maintenance (completed 2026-04-08)

## Phase Details

### Phase 1: Foundation and Safety
**Goal**: The kb/ folder structure, schema contracts, and safety boundaries are established so all downstream compilation has a stable foundation to build on
**Depends on**: Nothing (first phase)
**Requirements**: FOUND-01, FOUND-02, FOUND-03, FOUND-04, SAFE-01, SAFE-02
**Success Criteria** (what must be TRUE):
  1. Running `kb init` creates the full folder structure (raw/, wiki/, index/, prompts/, reports/) inside the Obsidian vault
  2. README.md at kb/ root describes the system conventions, operations, and routing so any LLM agent can read it and understand how to operate the knowledge base
  3. A frontmatter Zod schema exists and validates/rejects sample YAML -- correct frontmatter passes, malformed frontmatter fails with clear error messages
  4. The .compile-state.json file format is defined and the system can read/write it (empty state for a fresh vault, populated state after operations)
  5. Any operation that would modify a file inside raw/ is blocked and produces an error -- the raw source boundary is enforced in code, not just convention
**Plans**: 3 plans

Plans:
- [x] 01-01-PLAN.md -- Bootstrap kb-tools project, define Zod schemas and type contracts, implement frontmatter and state helpers
- [x] 01-02-PLAN.md -- Implement raw boundary guard, atomic writes, config management, and vault structure creation
- [x] 01-03-PLAN.md -- Wire CLI entry point with init and validate commands, integration tests

### Phase 2: Core Compilation Pipeline
**Goal**: Users can compile a topic's raw sources and get well-structured, interlinked wiki pages with validated wikilinks, correct frontmatter, and up-to-date indexes
**Depends on**: Phase 1
**Requirements**: COMP-01, COMP-02, COMP-03, COMP-04, COMP-05, COMP-06, COMP-07, COMP-08, LINK-01, LINK-02, LINK-03, LINK-04
**Success Criteria** (what must be TRUE):
  1. User can run `kb compile <topic>` and get structured wiki pages generated from that topic's raw sources -- messy inputs become organized encyclopedia articles with concept-based page boundaries
  2. Every compiled wiki page has valid YAML frontmatter (source: agent, view, compiled date, raw_sources list, concepts list) that passes Zod validation
  3. Compiled pages contain [[wikilinks]] between related concepts and back to raw source files -- all links resolve to actual files, and broken links are caught in a validation report before writing
  4. Per-topic index and master index are regenerated after every compile, listing all concepts with summaries and navigation links
  5. Prompt templates exist as self-contained markdown files in prompts/ -- one per operation type -- and compilation uses the reference prompt template by default
**Plans**: 3 plans

Plans:
- [ ] 02-01-PLAN.md -- Type contracts, link validator, index generator, token counter, and prompt loader utility modules with unit tests
- [ ] 02-02-PLAN.md -- LLM subprocess wrapper, compiler orchestrator pipeline, and compile-reference.md prompt template with integration tests
- [ ] 02-03-PLAN.md -- CLI compile command, init prompt template creation, and end-to-end human verification

### Phase 2.1: Personal Notes Integration [INSERTED]
**Goal**: Personal notes live in a protected `notes/{topic}/` folder that the LLM can read for context during compilation but never modify -- indexes clearly distinguish human-written notes from agent-generated wiki articles
**Depends on**: Phase 2
**Requirements**: NOTE-01, NOTE-02, NOTE-03, NOTE-04, NOTE-05, NOTE-06, NOTE-07
**Success Criteria** (what must be TRUE):
  1. `kb init` creates the `notes/` directory in the vault alongside `raw/`, `wiki/`, and `index/`
  2. Any write operation targeting `notes/` is blocked with a clear error -- same protection boundary as `raw/`
  3. `kb compile <topic>` reads notes from `notes/{topic}/` and provides them to the LLM as read-only context -- the LLM can reference and link to personal notes, but no files in `notes/` are ever created, modified, or deleted by the system
  4. Compiled wiki pages can contain `[[wikilinks]]` to personal notes that resolve correctly in Obsidian
  5. Per-topic indexes include a clearly labeled "Personal Notes" section listing all notes for the topic
  6. Master index includes personal note counts per topic alongside wiki article counts
  7. `kb validate` skips notes entirely -- no frontmatter enforcement (per user decision, notes are zero-friction)
**Plans**: 2 plans

Plans:
- [x] 02.1-01-PLAN.md -- Notes/ directory in vault structure, write-protection boundary (assertNotNotes), and init README documentation
- [ ] 02.1-02-PLAN.md -- Notes reading in compilation pipeline, prompt template update, programmatic index sections, and master index Notes column

### Phase 3: Incremental Ingestion
**Goal**: The wiki grows organically one source at a time -- each new source updates existing wiki pages and creates new ones as needed, with all activity logged chronologically
**Depends on**: Phase 2
**Requirements**: INGS-01, INGS-02, INGS-03, INGS-04, INGS-05, LOG-01, LOG-02
**Success Criteria** (what must be TRUE):
  1. User can run `kb ingest <topic> <file>` to process a single new source -- the LLM reads the existing wiki + the new source and makes targeted updates to relevant pages
  2. Ingestion updates existing wiki pages where the new source adds information, strengthens claims, or introduces contradictions -- not just appending, but integrating
  3. Ingestion creates new wiki pages when the source covers concepts not yet in the wiki and no good connection to existing pages exists
  4. Every ingest, compile, and query operation is appended to `log.md` with a timestamp, operation type, and summary -- giving the LLM temporal context about the wiki's evolution
  5. `kb compile` remains available for bootstrapping a topic from scratch (many sources at once), while `kb ingest` is the primary workflow for ongoing growth
**Plans**: 3 plans

Plans:
- [x] 03-01-PLAN.md -- Activity log module and change detector module with unit tests, diff dependency installation
- [x] 03-02-PLAN.md -- Core ingestion pipeline (ingester.ts), ingest.md prompt template, integration tests with mocked LLM
- [x] 03-03-PLAN.md -- CLI ingest command, retroactive compile logging, init updates for log.md and ingest prompt

### Phase 4: Operational Features
**Goal**: Users can query their knowledge base, audit it for quality (lint), and file valuable query results back into the wiki
**Depends on**: Phase 3
**Requirements**: QURY-01, QURY-02, QURY-03, QURY-04, HLTH-01, HLTH-02, HLTH-03, HLTH-04, HLTH-05
**Success Criteria** (what must be TRUE):
  1. User can query the knowledge base and get a synthesized answer that cites which wiki pages and raw sources were consulted -- the query follows the layered flow (index first, drill down only as needed)
  2. Valuable query results can be filed back into the wiki as new pages -- explorations compound in the knowledge base just like ingested sources do
  3. User can run a health check (lint) on a topic that identifies: gaps (concepts in raw sources but missing from wiki), staleness (wiki pages from changed sources), orphan pages (no inbound links), missing cross-references, and contradictions between pages
  4. Health check suggests new questions to investigate and new sources to look for
**Plans**: 3 plans

Plans:
- [x] 04-01-PLAN.md -- Query pipeline (querier.ts), query.md prompt template, kb query CLI command with --save flag, LogEntry extension
- [x] 04-02-PLAN.md -- Lint pipeline (linter.ts) with deterministic staleness/orphan detection + LLM semantic analysis, lint.md prompt template, kb lint CLI command
- [x] 04-03-PLAN.md -- Init updates: copy query.md and lint.md prompt templates, create reports/ directory, update README documentation

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 2.1 -> 3 -> 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation and Safety | 3/3 | Complete    | 2026-04-04 |
| 2. Core Compilation Pipeline | 3/3 | Complete   | 2026-04-07 |
| 2.1. Personal Notes Integration | 1/2 | Complete    | 2026-04-08 |
| 3. Incremental Ingestion | 3/3 | Complete | 2026-04-08 |
| 4. Operational Features | 3/3 | Complete | 2026-04-08 |
