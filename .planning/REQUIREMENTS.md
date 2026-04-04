# Requirements: LLM Knowledge Base System

**Defined:** 2026-04-04
**Core Value:** Raw sources go in, structured interlinked knowledge comes out -- the LLM compiles, indexes, and navigates a compression pyramid so the user can learn and query their accumulated knowledge efficiently.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Foundation

- [x] **FOUND-01**: System scaffolds the `kb/` folder structure inside an Obsidian vault with `raw/`, `wiki/`, `index/`, `prompts/`, and `reports/` directories
- [x] **FOUND-02**: README.md at `kb/` root serves as the master skill file -- describes conventions, operations, and routing for any LLM agent
- [x] **FOUND-03**: Frontmatter schema is defined and enforced (source, view, compiled date, raw_sources, concepts) via Zod validation
- [x] **FOUND-04**: Compilation state file (`.compile-state.json`) tracks file hashes, prompt hashes, and compile timestamps

### Compilation

- [x] **COMP-01**: User can compile a topic's raw sources into structured reference wiki pages via a configurable prompt template
- [x] **COMP-02**: Compilation produces well-organized wiki articles with concept-based page boundaries from messy raw inputs
- [x] **COMP-03**: Every compiled wiki page includes correct YAML frontmatter (source: agent, view, compiled date, raw_sources list, concepts list)
- [x] **COMP-04**: Compilation generates `[[wikilinks]]` between related concepts within the same topic
- [x] **COMP-05**: Compilation generates `[[wikilinks]]` from wiki pages back to their raw source files
- [x] **COMP-06**: Per-topic index is regenerated after every compile -- lists all concepts with summaries and navigation links
- [x] **COMP-07**: Master index is regenerated after every compile -- lists all topics with concept counts and freshness indicators
- [x] **COMP-08**: Prompt templates are self-contained markdown files in `prompts/` -- one for each operation type (compile-reference, compile-learning, query, health-check, report)

### Incremental Compilation

- [ ] **INCR-01**: System detects new and modified raw sources via SHA-256 content hashing (not timestamps)
- [ ] **INCR-02**: Recompilation processes only changed/new raw sources -- unchanged sources are skipped
- [ ] **INCR-03**: When a compilation prompt changes, all wiki pages compiled with that prompt are invalidated and recompiled
- [ ] **INCR-04**: User can force a full recompilation of a topic regardless of change detection

### Link Integrity

- [x] **LINK-01**: Every `[[wikilink]]` in compiled output is validated against actual files before writing to disk
- [x] **LINK-02**: Unresolvable links are flagged in a validation report (not silently dropped or written as broken links)
- [x] **LINK-03**: Cross-topic wikilinks use full paths and resolve correctly in Obsidian
- [x] **LINK-04**: Wikilinks in YAML frontmatter are properly quoted per Obsidian 1.4+ requirements

### Query Flow

- [ ] **QURY-01**: User can query the knowledge base and get synthesized answers using the layered flow: index -> wiki -> raw drill-down
- [ ] **QURY-02**: Query prompt template instructs the LLM to start at indexes and drill down only as needed -- not context-stuff everything
- [ ] **QURY-03**: Query response cites which wiki pages and raw sources were consulted

### Dual Views

- [ ] **VIEW-01**: User can compile a topic using the learning prompt -- producing narrative, explanatory, human-optimized wiki pages
- [ ] **VIEW-02**: Reference and learning views coexist for the same topic in separate directories (`reference/`, `learning/`)
- [ ] **VIEW-03**: Both views are generated from the same raw sources using different prompt templates

### Health Checks

- [ ] **HLTH-01**: User can audit a topic for gaps -- concepts mentioned in raw sources but missing from wiki
- [ ] **HLTH-02**: User can audit a topic for staleness -- wiki pages compiled from sources that have since changed
- [ ] **HLTH-03**: Health check results are written to `reports/` as persistent markdown

### Reports

- [ ] **REPT-01**: User can save a Q&A exchange as a persistent markdown report in `reports/`
- [ ] **REPT-02**: Reports include frontmatter with date, query, and sources consulted
- [ ] **REPT-03**: Reports use `[[wikilinks]]` to reference relevant wiki pages and raw sources

### Raw Source Protection

- [x] **SAFE-01**: The system never modifies, moves, or deletes files in `raw/` -- this is an inviolable boundary
- [x] **SAFE-02**: Compiled output is written atomically -- partial compilation failures do not leave corrupted wiki pages

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Scale

- **SCAL-01**: Topics with 150+ sources automatically suggest sub-topic splitting
- **SCAL-02**: Chunked compilation for topics exceeding context window limits
- **SCAL-03**: Cross-topic dependency tracking -- recompile Topic B when Topic A references change

### Integrations

- **INTG-01**: Obsidian Web Clipper configured for one-click article -> `raw/` ingestion
- **INTG-02**: Git version control with meaningful commit messages after each compile
- **INTG-03**: Claude Code memory bridge -- `CLAUDE.md` references `kb/index/` for project context

### Advanced Operations

- **ADVN-01**: Custom compilation prompts beyond reference and learning (e.g., debate view, actionable-only view)
- **ADVN-02**: Web search enrichment during health checks to fill knowledge gaps
- **ADVN-03**: Contradiction detection between wiki articles within the same topic

## Out of Scope

| Feature | Reason |
|---------|--------|
| Vector database / RAG pipeline | Structured text + wikilinks replaces vector search -- core architectural thesis |
| Real-time file watching | Compilation is user-triggered batch; avoids wasted tokens on partial saves |
| Obsidian plugin development | Using native Obsidian features only; no custom plugin maintenance burden |
| Custom web UI | Obsidian handles browsing; Claude Code/Cowork handle operations |
| Multi-user collaboration | Personal knowledge base; share via git if needed |
| Automatic web scraping | User curates sources; LLM compiles -- clear role separation |
| Chat history persistence | Valuable Q&A becomes reports; ephemeral questions stay ephemeral |
| Fine-tuning pipeline | Context window approach works at personal scale; post-v1 when justified |
| Marp slide generation | Presentation layer can be added as a prompt template later |
| Dataview/Bases dynamic views | Enhancement layer; frontmatter supports it but not a dependency |
| Mobile app | Obsidian mobile handles reading |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-01 | Phase 1 | Complete |
| FOUND-02 | Phase 1 | Complete |
| FOUND-03 | Phase 1 | Complete |
| FOUND-04 | Phase 1 | Complete |
| COMP-01 | Phase 2 | Complete |
| COMP-02 | Phase 2 | Complete |
| COMP-03 | Phase 2 | Complete |
| COMP-04 | Phase 2 | Complete |
| COMP-05 | Phase 2 | Complete |
| COMP-06 | Phase 2 | Complete |
| COMP-07 | Phase 2 | Complete |
| COMP-08 | Phase 2 | Complete |
| INCR-01 | Phase 3 | Pending |
| INCR-02 | Phase 3 | Pending |
| INCR-03 | Phase 3 | Pending |
| INCR-04 | Phase 3 | Pending |
| LINK-01 | Phase 2 | Complete |
| LINK-02 | Phase 2 | Complete |
| LINK-03 | Phase 2 | Complete |
| LINK-04 | Phase 2 | Complete |
| QURY-01 | Phase 4 | Pending |
| QURY-02 | Phase 4 | Pending |
| QURY-03 | Phase 4 | Pending |
| VIEW-01 | Phase 4 | Pending |
| VIEW-02 | Phase 4 | Pending |
| VIEW-03 | Phase 4 | Pending |
| HLTH-01 | Phase 4 | Pending |
| HLTH-02 | Phase 4 | Pending |
| HLTH-03 | Phase 4 | Pending |
| REPT-01 | Phase 4 | Pending |
| REPT-02 | Phase 4 | Pending |
| REPT-03 | Phase 4 | Pending |
| SAFE-01 | Phase 1 | Complete |
| SAFE-02 | Phase 1 | Complete |

**Coverage:**
- v1 requirements: 34 total
- Mapped to phases: 34
- Unmapped: 0

---
*Requirements defined: 2026-04-04*
*Last updated: 2026-04-04 after roadmap creation*
