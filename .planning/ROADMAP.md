# Roadmap: LLM Knowledge Base System

## Overview

This roadmap delivers a personal knowledge base compiler where raw sources go in and structured, interlinked markdown wikis come out. The build progresses from vault scaffolding and schema contracts (Phase 1), through the core LLM compilation pipeline with link validation (Phase 2), to incremental compilation for cost control (Phase 3), and finally the operational features that make the knowledge base useful day-to-day -- querying, health checks, dual views, and report export (Phase 4).

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation and Safety** - Vault scaffolding, frontmatter schema, compile state format, raw source protection guarantees (completed 2026-04-04)
- [ ] **Phase 2: Core Compilation Pipeline** - End-to-end compilation of raw sources into validated, interlinked wiki pages with indexes
- [ ] **Phase 3: Incremental Compilation** - Hash-based change detection so only new/modified sources are recompiled
- [ ] **Phase 4: Operational Features** - Query flow, dual views, health checks, and report export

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

### Phase 3: Incremental Compilation
**Goal**: Recompilation is fast and cheap -- only new or changed raw sources are processed, and prompt changes correctly invalidate affected pages
**Depends on**: Phase 2
**Requirements**: INCR-01, INCR-02, INCR-03, INCR-04
**Success Criteria** (what must be TRUE):
  1. After an initial compile, running `kb compile <topic>` again with no changes skips all sources and completes near-instantly
  2. Adding or modifying a raw source file triggers recompilation of only the affected pages -- unchanged sources are skipped (verified by compile output showing skip/compile counts)
  3. Editing a prompt template invalidates and recompiles all wiki pages that were compiled with that prompt
  4. User can run `kb compile <topic> --force` to force full recompilation regardless of change detection
**Plans**: TBD

Plans:
- [ ] 03-01: TBD

### Phase 4: Operational Features
**Goal**: Users can query their knowledge base, audit it for quality, view topics in different formats, and save valuable exchanges as persistent reports
**Depends on**: Phase 3
**Requirements**: QURY-01, QURY-02, QURY-03, VIEW-01, VIEW-02, VIEW-03, HLTH-01, HLTH-02, HLTH-03, REPT-01, REPT-02, REPT-03
**Success Criteria** (what must be TRUE):
  1. User can query the knowledge base and get a synthesized answer that cites which wiki pages and raw sources were consulted -- the query follows the layered flow (index first, drill down only as needed)
  2. User can compile a topic with the learning prompt and get narrative, human-optimized wiki pages that coexist alongside the reference view in separate directories
  3. User can run a health check on a topic and get a report identifying gaps (concepts in raw sources but missing from wiki) and staleness (wiki pages compiled from since-changed sources)
  4. User can save a Q&A exchange as a persistent markdown report in reports/ with frontmatter (date, query, sources) and wikilinks to relevant pages
**Plans**: TBD

Plans:
- [ ] 04-01: TBD
- [ ] 04-02: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation and Safety | 3/3 | Complete    | 2026-04-04 |
| 2. Core Compilation Pipeline | 2/3 | In Progress|  |
| 3. Incremental Compilation | 0/? | Not started | - |
| 4. Operational Features | 0/? | Not started | - |
