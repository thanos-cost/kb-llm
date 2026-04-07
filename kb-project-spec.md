# LLM Knowledge Base System — Project Spec

## Vision

A personal knowledge base system where raw sources (books, articles, notes, papers) are collected by the user and compiled by an LLM into structured, interlinked markdown wikis. The system lives inside an existing Obsidian vault as a self-contained folder. The user reads and browses in Obsidian. The LLM builds, maintains, and queries the knowledge.

Inspired by Andrej Karpathy's "LLM Knowledge Bases" post (April 2026).

---

## Core Principles

1. **Raw sources are sacred** — the agent never modifies files in `raw/`
2. **The wiki is the agent's domain** — the user reads but never edits compiled output
3. **The prompt is the product** — the compilation prompt shapes how knowledge is structured and presented
4. **Links are the retrieval mechanism** — Obsidian `[[wikilinks]]` connect layers and guide both human navigation and LLM queries
5. **Every agent-written file is tagged** — frontmatter with `source: agent` so you always know what's yours and what's generated
6. **Start from indexes, drill down** — queries navigate a compression pyramid, not brute-force context stuffing

---

## Architecture

### Compression Pyramid

The system organizes knowledge into layers of increasing compression. Queries start at the top and drill down only as needed.

```
         ┌─────────────┐
         │   Indexes    │   ~1% of total content
         │              │   What topics exist, what's in each
         ├──────────────┤
         │    Wikis     │   ~10-15% of total content
         │              │   Synthesized understanding per concept
         ├──────────────┤
         │  Raw Sources │   100% of total content
         │              │   Original books, articles, notes
         └──────────────┘
```

### Interfaces

| Interface | Role | Access |
|-----------|------|--------|
| **Claude Code** | Engine — compiles, maintains, health-checks | Reads and writes `kb/` |
| **Claude Cowork** | Reading room — Q&A, exploration, chat | Reads `kb/`, updates wikis via `kb update` |
| **Obsidian** | Browser — read, navigate, graph view | Reads everything, user edits only `raw/` |

---

## Folder Structure

Lives inside the user's existing Obsidian vault as a top-level folder.

```
kb/
├── README.md                          # THE SKILL — system description,
│                                      # conventions, operation routing
│
├── prompts/                           # Compilation and operation instructions
│   ├── compile.md                     # Raw → structured wiki pages with source citations
│   ├── query.md                       # How to navigate kb to answer questions
│   ├── health-check.md                # How to audit a topic for gaps
│   └── update.md                      # How to fold chat insights into wikis
│
├── raw/                               # USER-MANAGED — source material
│   └── {topic}/
│       ├── books/
│       │   └── book-title.md
│       ├── articles/
│       │   └── article-title.md       # Via Obsidian Web Clipper
│       ├── personal/
│       │   └── my-notes.md            # User's own thoughts and observations
│       └── assets/
│           └── image.png              # Images referenced by sources
│
├── wiki/                              # AGENT-MANAGED — compiled knowledge
│   └── {topic}/
│       ├── concept-a.md
│       ├── concept-b.md
│       └── connections.md             # Cross-references within and across topics
│
└── index/                             # AGENT-MANAGED — navigation layer
    ├── master-index.md                # All topics, key concepts, freshness
    └── {topic}-index.md               # Per-topic: list of wiki pages + summaries
```

---

## Workflow

### Inputs (User Provides)

| Source Type | How | Destination |
|-------------|-----|-------------|
| Web articles | Obsidian Web Clipper | `raw/{topic}/articles/` |
| Books | Markdown conversion or chapter notes | `raw/{topic}/books/` |
| Personal notes | Write directly in Obsidian | `raw/{topic}/personal/` |
| PDFs/papers | Drop into folder | `raw/{topic}/articles/` |
| Images/screenshots | Drop into folder | `raw/{topic}/assets/` |

### Processing (Claude Code Performs)

**Compile** — "Compile topic X using the reference prompt"
- Reads all sources in `raw/{topic}/`
- Reads the specified compilation prompt from `prompts/`
- Generates/updates wiki pages in `wiki/{topic}/`
- Creates `[[wikilinks]]` between concepts and back to raw sources
- Updates `index/{topic}-index.md` and `index/master-index.md`
- Incremental by default — only processes new/changed sources

**Health Check** — "Audit topic X"
- Reads wiki and raw sources for a topic
- Identifies gaps, contradictions, stale content
- Suggests new questions worth exploring

**Query** — "What does my kb say about Y?" (via Claude Code or Cowork)
- Reads `index/master-index.md` → identifies relevant topics
- Reads `index/{topic}-index.md` → identifies relevant wiki pages
- Reads wiki pages → answers if sufficient
- Follows `[[wikilinks]]` to related concepts as needed
- Drills to raw sources via `[[raw/...]]` links only if specifics needed

**Update** — "Fold chat insights into wikis"
- Takes chat transcript and topic context
- Updates existing wiki pages with new insights
- Creates new wiki pages when chat covers uncovered raw material
- All knowledge lives in `wiki/`, no separate reports folder

### Outputs

- Structured wiki pages with summaries, concepts, `[[wikilinks]]`, paragraph-level source citations
- Index files for navigation
- Cross-topic connection maps

### Maintenance

- **Incremental compilation**: only new/changed raw sources processed
- **Health checks**: user-triggered when a topic feels stale
- **Index refresh**: automatic after every compile
- **Chat-to-wiki updates**: valuable insights from chats are folded back into wiki pages

---

## Frontmatter Convention

Every agent-written file includes:

```yaml
---
source: agent
compiled: 2026-04-04              # when this file was last compiled
raw_sources:                      # which raw files informed this page
  - "[[raw/topic/books/book-a]]"
  - "[[raw/topic/articles/article-b]]"
concepts:                         # tagged concepts for filtering
  - concept-x
  - concept-y
---
```

---

## Link System

Obsidian `[[wikilinks]]` serve as both human navigation and LLM retrieval pointers.

| Link Type | Direction | Purpose | Example |
|-----------|-----------|---------|---------|
| Wiki → Wiki | Lateral | Concept connections | `[[confirmation-bias]]` |
| Wiki → Raw | Down | Source citation | `[[raw/topic/books/book-a\|Kahneman Ch.11]]` |
| Index → Wiki | Down | Navigation | `[[wiki/topic/concept-a\|Summary]]` |
| Wiki → Wiki (cross-topic) | Lateral | Cross-topic connection | `[[wiki/other-topic/related-concept]]` |

---

## Core Features (v1)

1. **Topic-based organization** — each research area is a self-contained topic with its own raw sources, wiki pages, and index
2. **Compile pipeline** — raw sources → structured wiki pages with paragraph-level source citations
3. **Chat-to-wiki updates** — chat insights are folded back into existing wikis or create new ones
4. **Auto-indexing** — master index + per-topic indexes, maintained on every compile
5. **Wikilink graph** — explicit connections between concepts, topics, and sources
6. **Layered query flow** — index → wiki → raw drill-down, efficient context usage
7. **Health checks** — audit topics for gaps, contradictions, staleness
8. **Chat via Cowork** — point Cowork at `kb/` folder for conversational Q&A
9. **Frontmatter discipline** — every agent file tagged with source, date, raw sources, concepts

---

## Prompt System

### README.md (The Skill)

The `README.md` at `kb/` root is the master instruction file. It describes:
- The folder structure and conventions
- What each operation does
- Which prompt file to use for each operation
- Frontmatter and linking rules
- What the agent must never do (modify raw/, write without frontmatter)

Both Claude Code and Cowork read this file first. It governs all agent behavior within the kb.

### Prompt Templates

Each prompt in `prompts/` is a self-contained instruction set for one operation:

| Prompt | Used By | Purpose |
|--------|---------|---------|
| `compile.md` | Claude Code | Compile raw → structured wiki with paragraph-level citations |
| `query.md` | Cowork / Claude Code | Navigate kb layers to answer a question |
| `health-check.md` | Claude Code | Audit topic for gaps and issues |
| `update.md` | Claude Code | Fold chat insights into existing/new wiki pages |

---

## Size Management

| Topic Size | Sources | Strategy |
|------------|---------|----------|
| **Small** | Up to ~50 sources, ~200k words | Claude reads wiki pages directly |
| **Medium** | 50-150 sources | Claude reads indexes + wiki summaries, drills into raw selectively |
| **Large** | 150+ sources | Split into sub-topics; index layer becomes critical |

The index layer is what makes larger topics work — Claude reads a small index to understand what exists, then reads only what's relevant to the question.

---

## Limitations

- **Context window ceiling** — works well up to ~400k words per topic; beyond that, split into sub-topics
- **Not real-time** — compilation is a batch process triggered by the user
- **LLM synthesis, not ground truth** — wiki pages are synthesized reference; always verify against raw sources for exact facts
- **Token cost** — full recompilation of a large topic is expensive; incremental updates are cheaper
- **Search noise in vault** — mitigated by folder conventions and frontmatter tags, not fully eliminated

## Strengths

- **Plain markdown** — no vendor lock-in, works everywhere, version-controllable with git
- **Compounds over time** — each topic gets richer as sources are added
- **No RAG infrastructure needed** — structured text + indexes + wikilinks replaces vector databases at practical scale
- **Dual-use** — browse in Obsidian for learning, feed to Claude for coding context and Q&A
- **Auditable retrieval** — links are explicit and inspectable, unlike vector similarity
- **Iterative improvement** — chat sessions fold insights back into wikis, building knowledge over time

---

## Extensions (Post v1)

| Extension | What It Adds |
|-----------|-------------|
| **Obsidian Web Clipper** | One-click article → `raw/` with configured target folder |
| **Obsidian Skills** (kepano) | Agent-native Obsidian markdown, Bases, Canvas, CLI |
| **Defuddle** | Cleaner web extraction, less token waste |
| **Git version control** | Track wiki evolution, diff changes, rollback bad compiles |
| **Claude Code memory bridge** | CLAUDE.md references `kb/index/` for project context |
| **Web search enrichment** | LLM fetches missing info during health checks |
| **Marp slides** | Generate presentations from wiki content |
| **Dataview/Bases** | Dynamic views inside Obsidian (filter by concept, date, etc.) |
| **Custom compile prompts** | Debate view, actionable-only view, comparison view, etc. |
| **Finetuning pipeline** | Synthetic data from wiki → finetune a model on your domain |

---

## Open Questions

1. **Obsidian vault location** — where does the user's vault live on disk?
2. **First topic** — which research topic to start with for the pilot?
3. **Book ingestion** — preferred format for books (full markdown, chapter summaries, highlights)?
4. **Git** — initialize git in `kb/` from the start?
