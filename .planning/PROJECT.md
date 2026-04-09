# LLM Knowledge Base System

## What This Is

A personal knowledge base CLI (`kb`) where raw sources (books, articles, notes, papers) are compiled by an LLM into structured, interlinked markdown wikis inside an Obsidian vault. Six commands — `init`, `compile`, `ingest`, `query`, `lint`, `validate` — cover the full lifecycle from vault creation through ongoing knowledge maintenance. Built with TypeScript, Zod schemas, and Claude as the LLM engine.

## Core Value

Raw sources go in, structured interlinked knowledge comes out — the LLM compiles, indexes, and navigates a compression pyramid so the user can learn and query their accumulated knowledge efficiently.

## Current State

**Shipped:** v1.0 (2026-04-08)
**Codebase:** 4,229 LOC TypeScript source | 2,756 LOC tests | 138 tests (vitest)
**CLI commands:** `kb init`, `kb compile`, `kb ingest`, `kb query`, `kb lint`, `kb validate`

## Requirements

### Validated

- ✓ Topic-based organization with self-contained raw sources, wiki views, and indexes per topic — v1.0
- ✓ Compile pipeline — raw sources to structured wiki pages via configurable prompts — v1.0
- ✓ Auto-indexing — master index + per-topic indexes maintained on every compile — v1.0
- ✓ Wikilink graph — explicit `[[wikilinks]]` connecting concepts, topics, and raw sources — v1.0
- ✓ Frontmatter discipline — every agent file tagged with source, date, raw sources, concepts — v1.0
- ✓ README.md as the master skill file — system description, conventions, operation routing — v1.0
- ✓ Prompt templates — self-contained instruction sets for compile, ingest, query, and lint operations — v1.0
- ✓ Personal notes — user-written notes in `notes/{topic}/` are protected, visible to LLM during compilation, included in indexes — v1.0
- ✓ Incremental ingestion — `kb ingest` processes single sources into existing wiki with change detection and activity logging — v1.0
- ✓ Layered query flow — index → wiki → raw drill-down for efficient context usage — v1.0
- ✓ Health checks — audit topics for gaps, contradictions, staleness, and orphan pages — v1.0
- ✓ Query result filing — `kb query --save` folds insights back into the wiki as referenceable sources — v1.0

### Active

(None — next milestone requirements TBD)

### Deferred

- CITE-01: Paragraph-level citation enforcement — prompts instruct LLM to cite sources, but no post-LLM validation exists. Could be addressed as a lint rule or post-compile validation step.

### Out of Scope

- Real-time sync / live watching for file changes — compilation is user-triggered batch
- Obsidian plugin development — using native Obsidian features and existing plugins only
- RAG / vector database infrastructure — structured text + indexes + wikilinks replaces vector search
- Mobile app — Obsidian mobile handles reading, no custom app needed
- Finetuning pipeline — post-v1 extension
- Web search enrichment during health checks — post-v1 extension
- Marp slide generation — post-v1 extension
- Dataview/Bases dynamic views — post-v1 extension

## Context

- The system lives as a top-level `kb/` folder inside the user's existing Obsidian vault
- Three interfaces: Claude Code (engine — compiles, maintains), Claude Cowork (reading room — Q&A), Obsidian (browser — read, navigate)
- Raw sources are sacred — the agent never modifies files in `raw/`
- Personal notes are sacred — the agent reads `notes/` for context but never modifies files there
- The wiki is the agent's domain — the user reads but never edits compiled output
- The compression pyramid has three layers: Indexes (~1% of content), Wikis (~10-15%), Raw Sources (100%)
- Links serve dual purpose: human navigation in Obsidian and LLM retrieval pointers
- Tech stack: TypeScript, Node.js, Zod v4, Commander.js, vitest, gray-matter, diff, write-file-atomic

## Constraints

- **Platform**: Must work as plain markdown inside an Obsidian vault — no vendor lock-in, no custom infrastructure
- **Agent boundaries**: Agent reads/writes `kb/` but never modifies `raw/` or `notes/` — raw sources and personal notes are user-managed
- **Frontmatter**: Every agent-written file must include frontmatter with `source: agent`, view type, compiled date, raw sources, and concepts
- **Link format**: Must use Obsidian `[[wikilinks]]` syntax for all cross-references
- **Token cost**: Full recompilation of large topics is expensive — incremental updates by default

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Plain markdown over database | No vendor lock-in, works everywhere, version-controllable with git | ✓ Good — zero infrastructure, git-friendly |
| Compression pyramid over flat wiki | Enables efficient LLM querying without context stuffing | ✓ Good — query pipeline uses 150K budget gate |
| Single unified wiki view | One prompt per topic, focused on learning and consolidation | ✓ Good — simple mental model |
| Wikilinks over vector search | Auditable retrieval, explicit connections, no infrastructure needed | ✓ Good — link graph powers orphan detection |
| Obsidian as browser, Claude as engine | Leverages Obsidian's graph view and navigation without building UI | ✓ Good — clear separation of concerns |
| README.md as skill file | Single entry point for both Claude Code and Cowork to understand the system | ✓ Good — agents self-orient from README |
| Preservation-first ingestion | Existing wiki pages placed first in prompt to anchor LLM on not destroying content | ✓ Good — prevents regression during incremental updates |
| Deterministic + LLM hybrid lint | Staleness/orphans computed deterministically; gaps/contradictions delegated to LLM | ✓ Good — reliable metrics + semantic insight |
| `fileQueryResult` bypasses safeWrite | Reports belong in raw/ but safeWrite blocks raw/ writes; intentional bypass documented | ⚠️ Revisit — consider reports/ as separate safe directory |

---
*Last updated: 2026-04-08 after v1.0 milestone*
