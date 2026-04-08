# Requirements: LLM Knowledge Base System

**Defined:** 2026-04-04
**Core Value:** Raw sources go in, structured interlinked knowledge comes out -- the LLM compiles, indexes, and navigates a compression pyramid so the user can learn and query their accumulated knowledge efficiently.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Foundation

- [x] **FOUND-01**: System scaffolds the `kb/` folder structure inside an Obsidian vault with `raw/`, `wiki/`, `index/`, and `prompts/` directories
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
- [x] **COMP-08**: Prompt templates are self-contained markdown files in `prompts/` -- one for each operation type (compile, query, health-check, update)

### Incremental Ingestion

- [x] **INGS-01**: User can run `kb ingest <topic> <file>` to process a single new raw source into the existing wiki
- [x] **INGS-02**: Ingestion reads existing wiki pages for the topic, reads the new source, and updates relevant pages with new information (not just appending -- integrating)
- [x] **INGS-03**: Ingestion creates new wiki pages when the source covers concepts not yet in the wiki and no good connection to existing pages exists
- [x] **INGS-04**: Ingestion preserves paragraph-level source citations -- new claims cite the new source with chapter/section precision
- [x] **INGS-05**: `kb compile` remains available for bootstrapping (many sources at once) while `kb ingest` is the primary ongoing workflow

### Activity Log

- [x] **LOG-01**: `log.md` at kb/ root is an append-only chronological record of all operations (ingests, compiles, queries, lint passes) with timestamps
- [x] **LOG-02**: Each log entry includes operation type, topic, source/query, and a brief summary of what changed

### Personal Notes

- [x] **NOTE-01**: `kb init` creates `notes/` directory in the vault alongside `raw/`, `wiki/`, `index/`, and `prompts/`
- [x] **NOTE-02**: Personal notes live in `notes/{topic}/` with `source: human` frontmatter -- the system never modifies, moves, or deletes files in `notes/` (same protection boundary as `raw/`)
- [x] **NOTE-03**: During compilation, the LLM receives personal notes from `notes/{topic}/` as read-only context -- it can reference and link to them in wiki output, but never modifies the note files
- [x] **NOTE-04**: Per-topic indexes include a clearly labeled "Personal Notes" section listing notes alongside wiki articles, so both are discoverable from one place
- [x] **NOTE-05**: Master index includes personal note counts per topic alongside wiki article counts
- [x] **NOTE-06**: Wiki pages can contain `[[wikilinks]]` to personal notes and personal notes can link to wiki pages -- cross-linking between the two is fully supported and validated
- [x] **NOTE-07**: `kb validate` skips notes/ entirely -- notes require no frontmatter, the folder location is the signal, and validate never reports errors on note files

### Link Integrity

- [x] **LINK-01**: Every `[[wikilink]]` in compiled output is validated against actual files before writing to disk
- [x] **LINK-02**: Unresolvable links are flagged in a validation report (not silently dropped or written as broken links)
- [x] **LINK-03**: Cross-topic wikilinks use full paths and resolve correctly in Obsidian
- [x] **LINK-04**: Wikilinks in YAML frontmatter are properly quoted per Obsidian 1.4+ requirements

### Query Flow

- [x] **QURY-01**: User can query the knowledge base and get synthesized answers using the layered flow: index -> wiki -> raw drill-down
- [x] **QURY-02**: Query prompt template instructs the LLM to start at indexes and drill down only as needed -- not context-stuff everything
- [x] **QURY-03**: Query response cites which wiki pages and raw sources were consulted
- [x] **QURY-04**: Valuable query results can be filed back into the wiki as new pages -- explorations compound in the knowledge base

### Health Checks (Lint)

- [x] **HLTH-01**: User can audit a topic for gaps -- concepts mentioned in raw sources but missing from wiki
- [x] **HLTH-02**: User can audit a topic for staleness -- wiki pages compiled from sources that have since changed
- [x] **HLTH-03**: Lint identifies orphan pages (no inbound links), missing cross-references, and contradictions between pages
- [x] **HLTH-04**: Lint suggests new questions to investigate and new sources to look for
- [x] **HLTH-05**: Lint reviews the schema (README.md, prompt templates) against how the wiki has actually grown and suggests improvements -- e.g., new conventions, missing instructions, prompt tweaks based on observed output quality

### Source Citations

- [ ] **CITE-01**: Every paragraph in compiled wiki pages references the exact chapter/section of the raw source material -- markdown sources use `#heading` anchor links (clickable in Obsidian), PDFs use chapter/section text labels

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

- **ADVN-01**: Custom compilation prompts (e.g., debate view, actionable-only view)
- **ADVN-02**: Web search enrichment during health checks to fill knowledge gaps
- **ADVN-03**: Search engine integration (e.g., qmd) for wikis that outgrow index-based navigation

## Out of Scope

| Feature | Reason |
|---------|--------|
| Vector database / RAG pipeline | Structured text + wikilinks replaces vector search -- core architectural thesis |
| Real-time file watching | Compilation is user-triggered batch; avoids wasted tokens on partial saves |
| Obsidian plugin development | Using native Obsidian features only; no custom plugin maintenance burden |
| Custom web UI | Obsidian handles browsing; Claude Code/Cowork handle operations |
| Multi-user collaboration | Personal knowledge base; share via git if needed |
| Automatic web scraping | User curates sources; LLM compiles -- clear role separation |
| Chat history persistence | Valuable insights from chats are folded into wiki pages; ephemeral questions stay ephemeral |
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
| INGS-01 | Phase 3 | Complete |
| INGS-02 | Phase 3 | Complete |
| INGS-03 | Phase 3 | Complete |
| INGS-04 | Phase 3 | Complete |
| INGS-05 | Phase 3 | Complete |
| LOG-01 | Phase 3 | Complete |
| LOG-02 | Phase 3 | Complete |
| LINK-01 | Phase 2 | Complete |
| LINK-02 | Phase 2 | Complete |
| LINK-03 | Phase 2 | Complete |
| LINK-04 | Phase 2 | Complete |
| QURY-01 | Phase 4 | Complete |
| QURY-02 | Phase 4 | Complete |
| QURY-03 | Phase 4 | Complete |
| QURY-04 | Phase 4 | Complete |
| HLTH-01 | Phase 4 | Complete |
| HLTH-02 | Phase 4 | Complete |
| HLTH-03 | Phase 4 | Complete |
| HLTH-04 | Phase 4 | Complete |
| HLTH-05 | Phase 4 | Complete |
| NOTE-01 | Phase 2.1 | Complete |
| NOTE-02 | Phase 2.1 | Complete |
| NOTE-03 | Phase 2.1 | Complete |
| NOTE-04 | Phase 2.1 | Complete |
| NOTE-05 | Phase 2.1 | Complete |
| NOTE-06 | Phase 2.1 | Complete |
| NOTE-07 | Phase 2.1 | Complete |
| CITE-01 | Phase 2 | Pending |
| SAFE-01 | Phase 1 | Complete |
| SAFE-02 | Phase 1 | Complete |

**Coverage:**
- v1 requirements: 43 total
- Mapped to phases: 43
- Unmapped: 0

---
*Requirements defined: 2026-04-04*
*Last updated: 2026-04-04 after roadmap creation*
