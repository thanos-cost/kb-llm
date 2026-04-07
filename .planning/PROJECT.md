# LLM Knowledge Base System

## What This Is

A personal knowledge base system where raw sources (books, articles, notes, papers) are collected by the user and compiled by an LLM into structured, interlinked markdown wikis. The system lives inside an existing Obsidian vault as a self-contained folder. The user reads and browses in Obsidian; the LLM builds, maintains, and queries the knowledge. Inspired by Andrej Karpathy's "LLM Knowledge Bases" post (April 2026).

## Core Value

Raw sources go in, structured interlinked knowledge comes out — the LLM compiles, indexes, and navigates a compression pyramid so the user can learn and query their accumulated knowledge efficiently.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Topic-based organization with self-contained raw sources, wiki views, and indexes per topic
- [ ] Compile pipeline — raw sources to structured wiki pages via configurable prompts
- [ ] Auto-indexing — master index + per-topic indexes maintained on every compile
- [ ] Wikilink graph — explicit `[[wikilinks]]` connecting concepts, topics, and raw sources
- [ ] Layered query flow — index → wiki → raw drill-down for efficient context usage
- [ ] Health checks — audit topics for gaps, contradictions, and staleness
- [ ] Chat-to-wiki updates — chat sessions fold insights back into existing wikis or create new ones
- [ ] Paragraph-level source citations — every paragraph references exact chapter/section of raw material
- [ ] Personal notes — user-written notes in `notes/{topic}/` are protected (never modified by LLM), visible to LLM during compilation as read-only context, and included in indexes with clear `source: human` distinction
- [ ] Frontmatter discipline — every agent file tagged with source, date, raw sources, concepts
- [ ] README.md as the master skill file — system description, conventions, operation routing
- [ ] Prompt templates — self-contained instruction sets for compile, query, health-check, and update operations
- [ ] Incremental compilation — only new/changed raw sources processed on recompile

### Out of Scope

- Real-time sync / live watching for file changes — compilation is user-triggered batch
- Obsidian plugin development — using native Obsidian features and existing plugins only
- RAG / vector database infrastructure — structured text + indexes + wikilinks replaces vector search
- Mobile app — Obsidian mobile handles reading, no custom app needed
- Finetuning pipeline — post-v1 extension
- Web search enrichment during health checks — post-v1 extension
- Marp slide generation — post-v1 extension
- Dataview/Bases dynamic views — post-v1 extension
- Custom compile prompts beyond the default — post-v1 (though the architecture supports adding them)

## Context

- The system lives as a top-level `kb/` folder inside the user's existing Obsidian vault
- Three interfaces: Claude Code (engine — compiles, maintains), Claude Cowork (reading room — Q&A), Obsidian (browser — read, navigate)
- Raw sources are sacred — the agent never modifies files in `raw/`
- Personal notes are sacred — the agent reads `notes/` for context but never modifies files there
- The wiki is the agent's domain — the user reads but never edits compiled output
- The compression pyramid has three layers: Indexes (~1% of content), Wikis (~10-15%), Raw Sources (100%)
- Links serve dual purpose: human navigation in Obsidian and LLM retrieval pointers
- Size management: small topics (<50 sources) read directly, medium (50-150) use indexes, large (150+) split into sub-topics
- Context window ceiling around ~400k words per topic; beyond that, split into sub-topics

## Constraints

- **Platform**: Must work as plain markdown inside an Obsidian vault — no vendor lock-in, no custom infrastructure
- **Agent boundaries**: Agent reads/writes `kb/` but never modifies `raw/` or `notes/` — raw sources and personal notes are user-managed
- **Frontmatter**: Every agent-written file must include frontmatter with `source: agent`, view type, compiled date, raw sources, and concepts
- **Link format**: Must use Obsidian `[[wikilinks]]` syntax for all cross-references
- **Token cost**: Full recompilation of large topics is expensive — incremental updates by default
- **Obsidian vault location**: TBD — need to determine where the user's vault lives on disk

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Plain markdown over database | No vendor lock-in, works everywhere, version-controllable with git | — Pending |
| Compression pyramid over flat wiki | Enables efficient LLM querying without context stuffing | — Pending |
| Single unified wiki view | One prompt per topic, focused on learning and consolidation | — Pending |
| Chat-to-wiki updates | Chat insights fold back into wikis instead of separate reports | — Pending |
| Wikilinks over vector search | Auditable retrieval, explicit connections, no infrastructure needed | — Pending |
| Obsidian as browser, Claude as engine | Leverages Obsidian's graph view and navigation without building UI | — Pending |
| README.md as skill file | Single entry point for both Claude Code and Cowork to understand the system | — Pending |

---
*Last updated: 2026-04-07 — added personal notes integration to active requirements and context*
