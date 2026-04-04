# Feature Landscape

**Domain:** LLM-powered personal knowledge base / wiki compilation system
**Researched:** 2026-04-04

## Table Stakes

Features users expect from an LLM-powered knowledge base system. Missing any of these and the system feels broken or incomplete compared to what Karpathy described and what tools like NotebookLM, Mem, and Reflect offer.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Raw source ingestion** | The entire value proposition starts here -- drop files in, get structured knowledge out. Every competitor does this. | Low | Sacred boundary: agent never modifies raw sources. Obsidian Web Clipper handles web-to-markdown conversion. Support markdown, images, PDFs at minimum. |
| **LLM compilation to structured wiki** | The core innovation from Karpathy's workflow. Without this, you're just a note-taking app with an AI chatbot. | High | This is the engine. Raw sources go in, structured interlinked wiki articles come out. Must produce well-organized, encyclopedic-style articles from messy inputs. |
| **Wikilink interlinking** | Obsidian's graph view, backlinks panel, and navigation all depend on `[[wikilinks]]`. Without them, the compiled output is dead text. | Medium | Every concept, topic, and cross-reference must use Obsidian `[[wikilink]]` syntax. Links serve dual purpose: human navigation and LLM retrieval pointers. |
| **Frontmatter metadata** | Source provenance, compilation dates, and concept tagging are essential for trust and auditability. NotebookLM's source grounding proved users demand knowing *where* information came from. | Medium | Every agent-written file needs: `source: agent`, view type, compiled date, list of raw sources used, and concept tags. This is the traceability layer. |
| **Index files (master + per-topic)** | Without indexes, the LLM must re-read entire topics for every query. Karpathy's compression pyramid relies on indexes as the top layer (~1% of content). | Medium | Master index covers all topics. Per-topic indexes summarize that topic's wiki articles. Indexes are the LLM's "table of contents" for efficient retrieval. |
| **Topic-based organization** | Users think in topics (e.g., "Machine Learning", "Nutrition"). Flat organization becomes unusable past ~20 articles. Every wiki system uses some form of hierarchical organization. | Low | Self-contained folders per topic: each has its own `raw/`, wiki pages, and index. Clean separation means topics can grow independently. |
| **Querying against the knowledge base** | Users need to ask questions and get synthesized answers. This is table stakes since NotebookLM, Mem Chat, and Reflect all offer conversational Q&A against your notes. | Medium | Layered query flow: check index first, then relevant wiki pages, then drill into raw sources only if needed. Saves tokens and provides faster answers. |
| **Incremental compilation** | Full recompilation is expensive (tokens cost money). Karpathy's system processes new/changed sources incrementally. Users expect to add a source and have only that source integrated, not wait for a full rebuild. | High | Track which raw sources have been compiled (via frontmatter dates, file hashes, or a manifest). Only process new/changed files on recompile. This is critical for cost management. |
| **Source provenance / traceability** | Users need to trace any wiki claim back to its raw source. NotebookLM built its entire reputation on source grounding with inline citations. Without this, the wiki is an unverifiable black box. | Medium | Wiki articles must reference which raw sources informed them. Frontmatter lists raw sources; inline references or footnotes link specific claims to specific sources. |

## Differentiators

Features that set this system apart from competitors. Not expected by default, but create significant value. These are what make the system worth building vs. just using NotebookLM or Mem.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Dual wiki views (reference + learning)** | No competitor offers this. NotebookLM has one output style. Mem has one. The ability to compile the *same* raw sources into both a dense reference view (for LLM consumption and quick lookup) and a narrative learning view (for human understanding) is genuinely novel. | High | Reference view: dense, tagged, LLM-optimized, factual. Learning view: narrative, explanatory, uses analogies, human-optimized. Same sources, different compilation prompts. |
| **Compression pyramid architecture** | Karpathy described this but most implementations don't formalize it. Three layers: Indexes (~1%), Wikis (~10-15%), Raw Sources (100%). This enables efficient LLM querying without vector databases -- a genuine architectural advantage over RAG-based systems. | Medium | The pyramid is the key insight that replaces RAG. Instead of embedding + retrieval, you have structured summaries at multiple compression levels. The LLM navigates down only as needed. |
| **Health checks / knowledge auditing** | No consumer tool does this well. Karpathy mentions it. KnowledgeBase Guardian (GitHub) does contradiction detection. But automated auditing for gaps, contradictions, staleness, and missing connections is genuinely differentiated. | High | LLM scans the wiki for: contradictions between articles, gaps where topics are mentioned but not covered, stale content that may be outdated, and missing cross-references between related concepts. |
| **Report export (persistent Q&A)** | Most tools treat Q&A as ephemeral chat. Filing query results back into the wiki so every exploration compounds the knowledge base is a Karpathy innovation that almost nobody else implements. | Low | Save Q&A exchanges as persistent markdown files. These become part of the knowledge base, searchable and linkable. Knowledge compounds instead of evaporating. |
| **Prompt template architecture** | Self-contained, configurable prompt templates for each operation (compile, query, health-check, report) make the system extensible and transparent. Users can see and modify how the LLM processes their knowledge. | Medium | Each operation type has its own prompt template. Templates are stored as readable markdown files. Advanced users can customize compilation style, query behavior, or health check criteria. |
| **No infrastructure required** | While Notion, Mem, and Reflect all require cloud services, accounts, and subscriptions, this system is just markdown files on disk. No vector database, no server, no API keys beyond the LLM itself. Works offline (for reading). Version-controllable with git. | Low | This is an anti-infrastructure stance. Plain markdown + Obsidian + Claude = the entire stack. No vendor lock-in. No monthly fees beyond LLM API costs. Can switch LLM providers freely. |
| **README.md as skill file** | A single entry point that teaches any LLM agent how to operate the knowledge base. This makes the system portable across LLM providers and agents -- Claude Code, Claude Cowork, or any future agent can pick it up. | Low | The README describes the system's conventions, directory structure, and available operations. It's both documentation for humans and instructions for AI agents. |
| **Sub-topic splitting for scale** | Automatic splitting when topics exceed context window limits (~400K words). No consumer tool handles this gracefully -- they either hit context limits or degrade silently. | High | When a topic grows beyond ~150 sources, it should be split into sub-topics with their own indexes. The parent topic's index becomes a routing layer to sub-topics. |

## Anti-Features

Features to explicitly NOT build. These are tempting but would add complexity without proportional value, or would conflict with the system's core philosophy.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Real-time file watching / live sync** | Adds infrastructure complexity (file watchers, event systems, state management). Compilation is inherently a batch operation -- you want to review what changed before running it, not have it happen silently in the background. | User-triggered batch compilation. User adds sources, then explicitly runs compile. Simple, predictable, debuggable. |
| **Vector database / RAG pipeline** | The entire architectural thesis is that structured text + indexes + wikilinks *replaces* vector search. Adding RAG would undermine the core insight and add infrastructure the system is designed to avoid. NotebookLM already does RAG well -- don't compete there. | Compression pyramid (indexes, wikis, raw sources) provides structured retrieval. Wikilinks provide explicit connections. No embedding, no similarity search, no database. |
| **Obsidian plugin development** | Plugin development is a separate skill domain (TypeScript, Obsidian API, plugin ecosystem politics). The system should work with Obsidian's *native* features and existing community plugins, not require custom ones. | Use Obsidian as a browser only. Graph view, backlinks, search, and navigation all work natively with well-structured markdown and wikilinks. |
| **Custom UI / web interface** | Building a UI is a massive scope expansion. Obsidian is already an excellent markdown browser with graph visualization, search, and a plugin ecosystem. Building a competing UI is wasteful. | Obsidian for browsing/reading, Claude Code for engine operations, Claude Cowork for Q&A. Three interfaces, zero custom UI code. |
| **Multi-user collaboration** | Collaboration features (permissions, conflict resolution, real-time editing) are enormously complex and irrelevant for a *personal* knowledge base. Notion and Reflect already serve teams. | Single-user system. If someone wants to share knowledge, they share the folder or git repo. No access control, no merge conflicts, no presence indicators. |
| **Automatic web scraping / source discovery** | Auto-fetching sources introduces quality control problems, copyright issues, and removes the user's curation role. The *user* decides what goes into their knowledge base. | User manually adds sources using Obsidian Web Clipper or by dropping files into `raw/`. Curation is the user's job; compilation is the LLM's job. |
| **Chat history persistence within the tool** | Storing conversation state adds complexity and creates a parallel knowledge system alongside the wiki. Q&A results that matter should be *compiled into the wiki*, not stored as chat logs. | Report export: valuable Q&A gets saved as wiki-format markdown and filed back into the knowledge base. Ephemeral questions stay ephemeral. |
| **Dataview / Bases dynamic views** | These are powerful Obsidian features but add a dependency on specific plugins and query syntax. The knowledge base should work as plain markdown that any tool can read. | Plain markdown with frontmatter. If the user wants to layer Dataview queries on top later, the frontmatter is there to support it, but it's not a dependency. Post-v1 extension. |
| **Fine-tuning pipeline** | Fine-tuning an LLM on your knowledge base is Karpathy's long-term vision but is currently impractical for personal use (cost, infrastructure, model management). The context-window approach works well at personal scale (~100-400 articles). | Use the compression pyramid for efficient context usage. Fine-tuning is a post-v1 extension when the knowledge base is large enough to justify it. |
| **Slide generation (Marp)** | Karpathy mentions Marp slides as an output format, but it's a presentation layer that can be added later without architectural changes. Including it in v1 dilutes focus. | Post-v1 extension. The wiki format is the primary output. Slide generation can be added as another prompt template later. |

## Feature Dependencies

```
Topic-based organization
  --> Raw source ingestion (sources go into topic folders)
    --> LLM compilation (produces wiki articles from raw sources)
      --> Wikilink interlinking (compilation must generate [[wikilinks]])
      --> Frontmatter metadata (compilation must generate frontmatter)
      --> Source provenance (compilation must track which sources informed which articles)
      --> Index files (compilation must update indexes)
        --> Querying (query flow uses indexes as entry point)
        --> Health checks (auditing requires indexes + wiki articles to compare)
      --> Dual wiki views (same compilation pipeline, different prompts)
        --> Report export (query results filed back as wiki-format markdown)

Incremental compilation (depends on: compilation + frontmatter metadata for change tracking)

Sub-topic splitting (depends on: topic organization + index files + compilation at scale)

Prompt template architecture (depends on: compilation -- templates define how compilation works)

README.md skill file (depends on: all conventions being established first)
```

**Critical path:** Topic organization --> Source ingestion --> Compilation --> Wikilinks + Frontmatter + Indexes --> Querying

**Independent features (can be built in any order after compilation exists):**
- Health checks
- Report export
- Dual views (second view type)
- Sub-topic splitting
- Prompt template customization

## MVP Recommendation

**Phase 1 -- Core compilation pipeline (must work end-to-end):**

1. Topic-based folder structure with raw source organization
2. Single-view compilation (reference view first -- it's the LLM-readable foundation)
3. Wikilink generation during compilation
4. Frontmatter metadata on all compiled files
5. Per-topic index generation
6. Master index generation
7. README.md skill file

**Phase 2 -- Querying and incremental updates:**

1. Layered query flow (index --> wiki --> raw drill-down)
2. Incremental compilation (only new/changed sources)
3. Report export (save Q&A as persistent markdown)

**Phase 3 -- Second view and auditing:**

1. Learning view compilation (narrative, human-optimized)
2. Health checks (gaps, contradictions, staleness)

**Defer to post-v1:**

- Sub-topic splitting: Only needed at scale (150+ sources per topic). Build when you actually hit the limit.
- Marp slide generation: Presentation layer, not core knowledge management.
- Dataview/Bases integration: Enhancement layer, not core functionality.
- Fine-tuning pipeline: Requires significant scale to justify.
- Web search enrichment during health checks: Nice-to-have, not essential.

## Competitive Landscape Summary

| Tool | Strength | Weakness (our advantage) |
|------|----------|--------------------------|
| **NotebookLM** | Source grounding, citations, audio overviews | Closed system, no file ownership, limited organization, Google lock-in |
| **Notion AI** | Rich workspace, agents, collaboration | Cloud-dependent, expensive ($20/mo for AI), proprietary format, team-focused |
| **Mem AI** | Automatic organization, voice capture, AI surfacing | Cloud-only, no raw source separation, AI decides organization |
| **Reflect** | Backlink-aware AI, encryption, clean UX | Cloud-based, limited compilation, no wiki generation from sources |
| **Obsidian + plugins** | Local-first, graph view, massive plugin ecosystem | No compilation pipeline, AI plugins are fragmented, no structured knowledge generation |
| **This system** | Compilation pipeline, dual views, compression pyramid, no infrastructure, git-friendly | Requires Claude API costs, no GUI for operations, single-user only |

## Sources

- [Karpathy's LLM Knowledge Bases: The Post-Code AI Workflow](https://antigravity.codes/blog/karpathy-llm-knowledge-bases) -- Detailed breakdown of Karpathy's architecture
- [LLM Knowledge Bases post by Andrej Karpathy](https://deepakness.com/raw/llm-knowledge-bases/) -- Full text of original post
- [Karpathy shares 'LLM Knowledge Base' architecture (VentureBeat)](https://venturebeat.com/data/karpathy-shares-llm-knowledge-base-architecture-that-bypasses-rag-with-an) -- Industry analysis
- [Obsidian Skills by Steph Ango](https://github.com/kepano/obsidian-skills) -- Official agent skills for Obsidian
- [Mem AI review](https://www.fahimai.com/mem-ai) -- Mem 2.0 capabilities
- [Notion AI Review 2026](https://max-productive.ai/ai-tools/notion-ai/) -- Notion 3.0 agent features
- [Reflect Notes AI features](https://downloadchaos.com/blog/reflect-notes-ai-features-note-taking-innovation) -- Backlink-aware AI
- [NotebookLM source grounding](https://notebooklm.google/) -- Source citation approach
- [KnowledgeBase Guardian](https://github.com/datarootsio/knowledgebase_guardian) -- Contradiction detection in knowledge bases
- [DAIR.AI analysis of LLM Knowledge Bases](https://academy.dair.ai/blog/llm-knowledge-bases-karpathy) -- Technical analysis
