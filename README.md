# kb-tools

A CLI that turns your raw reading material — books, articles, PDFs, personal notes — into a structured, interlinked knowledge wiki. An LLM compiles your sources into concept pages with full source traceability, and the wiki evolves as you learn.

Built for [Obsidian](https://obsidian.md) vaults. Powered by [Claude Code](https://claude.ai/claude-code).

Inspired by Andrej Karpathy's ["LLM Knowledge Bases"](https://x.com/karpathy/status/2039805659525644595?s=20) post (April 2026).

```
         Index       (~1% of content)   What exists, navigation
         Wiki        (~10-15%)          Synthesized understanding
         Raw Sources (100%)             Original material
```

Queries navigate top-down. Compilation flows bottom-up.

---

## Why This Exists

Most note-taking ends the same way: you collect material, maybe highlight some passages, and it sits there. You meant to synthesize it, but synthesis is hard and time-consuming. So the raw material accumulates and the understanding never gets built.

kb-tools automates the synthesis step. You collect sources. The LLM reads all of them and produces structured wiki pages — with every paragraph traced back to the exact source and section it came from. You browse the wiki in Obsidian, follow wikilinks between concepts, and actually *use* what you've read.

But the real value isn't the initial compilation. It's what happens next.

### The Knowledge Loop

The wiki is designed to evolve as you use it:

1. **You collect sources** — drop books, articles, PDFs into a topic folder
2. **You compile** — the LLM synthesizes everything into interlinked wiki pages
3. **You explore** — browse in Obsidian, ask questions via Claude, have conversations about the material
4. **You capture** — type "capture" during any Claude conversation inside the kb folder, and Claude reviews what you discussed, updates existing wiki pages with new insights, and creates new pages for uncovered concepts
5. **You write notes** — your personal observations in the `notes/` folder are read as first-class source material in the next compilation, carrying equal weight to published sources
6. **You lint** — the system audits your wiki for gaps, contradictions, and missing coverage, telling you *what to read next*
7. **You add more sources** — and the cycle continues

Each pass through this loop makes the wiki richer. Your questions shape it. Your notes shape it. The gaps it identifies guide your reading. The knowledge compounds.

### What Makes This Different

**No RAG infrastructure.** No vector databases, no embedding pipelines, no similarity search. Structured markdown + wikilinks + a compression pyramid handles retrieval at practical scale. The LLM reads the index (~1% of content), identifies relevant wiki pages (~10-15%), and only drills into raw sources when needed.

**Auditable retrieval.** Every claim in the wiki links back to the specific chapter, section, or heading it came from. You can click through to verify anything. Unlike vector similarity, you can see exactly what the system is drawing on.

**Plain markdown, no lock-in.** Your knowledge base is a folder of `.md` files. It works in Obsidian, in any text editor, in git. If you stop using kb-tools tomorrow, you still have a perfectly usable wiki.

**Your thinking matters.** Personal notes aren't second-class citizens filed away separately — they're injected into every compilation as source material with the same weight as a published book. The wiki reflects *your* understanding, not just what the authors wrote.

---

## How It Works

### Topic-First Layout

Each research area is a self-contained folder:

```
your-obsidian-vault/
└── kb/
    ├── CLAUDE.md              # System guide (auto-generated, powers the capture workflow)
    ├── index.md               # Master index — all topics at a glance
    ├── prompts/               # Customizable prompt templates
    │   ├── compile.md
    │   ├── ingest.md
    │   ├── consolidate.md
    │   ├── query.md
    │   └── lint.md
    ├── reports/               # Lint reports
    ├── log.md                 # Activity log
    │
    ├── stoicism/              # One folder per topic (you create these)
    │   ├── index.md           # Topic index — navigation for this topic
    │   ├── raw/               # YOUR sources. Never touched by the system.
    │   │   ├── meditations-marcus-aurelius.md
    │   │   ├── letters-from-a-stoic.pdf
    │   │   └── seneca-on-anger.md
    │   ├── wiki/              # LLM-compiled pages. Auto-generated.
    │   │   ├── stoic-ethics.md
    │   │   ├── negative-visualization.md
    │   │   ├── dichotomy-of-control.md
    │   │   └── connections.md
    │   └── notes/             # YOUR notes. Read but never modified.
    │       └── why-stoicism-resonates.md
    │
    └── cognitive-psychology/  # Another topic
        ├── index.md
        ├── raw/
        ├── wiki/
        └── notes/
```

**Three ownership zones:**
- `raw/` — yours. You add sources here. The system reads them but **never writes, moves, or deletes** anything inside. This is enforced in code — any write attempt throws a `RawBoundaryError`.
- `notes/` — yours. Personal reflections, questions, observations. Same code-level protection as `raw/` (`NotesBoundaryError`). The system reads your notes during compilation as first-class source material, but cannot modify them.
- `wiki/` — the system's. Compiled pages with YAML frontmatter, wikilinks, and paragraph-level source citations. You read these in Obsidian but don't edit them — they get regenerated on each compile.

---

## Prerequisites

**Node.js 20 or later** — Node.js is the runtime that executes the `kb` command. Check if you have it:

```bash
node --version  # Should print v20.x.x or higher
```

If not installed, get it from [nodejs.org](https://nodejs.org/) (use the LTS version).

**Claude Code** — kb-tools calls Claude through the Claude Code CLI. You need it installed and authenticated with an active subscription.

```bash
claude --version  # Should print a version number
```

If not installed, see the [Claude Code docs](https://docs.anthropic.com/en/docs/claude-code).

---

## Quick Start

```bash
# Clone and install
git clone https://github.com/thanos-cost/kb-llm.git
cd kb-llm/kb-tools
npm install
sudo npm link --force   # Makes the "kb" command available globally (sudo needed on macOS)

# Initialize inside your Obsidian vault
kb init --vault-path /path/to/your/obsidian/vault

# Create your first topic and add sources
mkdir -p /path/to/your/obsidian/vault/kb/stoicism/raw
# Copy or move your source files (markdown, PDFs) into the raw/ folder

# Compile the topic into wiki pages
kb compile stoicism

# Query your knowledge base
kb query stoicism "What is the dichotomy of control?"

# Audit for gaps
kb lint stoicism
```

---

## Tutorial: Building a Knowledge Base From Scratch

Let's walk through a complete example — building a knowledge base about Stoic philosophy.

### 1. Initialize

```bash
kb init --vault-path ~/Documents/MyVault
```

This creates the `kb/` folder inside your vault with the system guide, prompt templates, and activity log.

### 2. Create a Topic and Add Sources

```bash
mkdir -p ~/Documents/MyVault/kb/stoicism/raw
```

Add your source material to `raw/`. These can be:
- Markdown files (book notes, article clippings, highlights)
- PDFs (papers, ebooks — text is extracted automatically during compilation)

```bash
# Example: copy some reading material in
cp meditations-notes.md ~/Documents/MyVault/kb/stoicism/raw/
cp letters-from-a-stoic.pdf ~/Documents/MyVault/kb/stoicism/raw/
```

### 3. Compile

```bash
kb compile stoicism
```

The system reads all your raw sources, sends them to Claude with the compilation prompt, and generates wiki pages in `stoicism/wiki/`. Each page has:
- YAML frontmatter (date, source list, concept tags)
- Structured sections that explain the concept
- Paragraph-level citations linking back to your raw sources
- Wikilinks connecting related concepts

Open your Obsidian vault and browse `kb/stoicism/wiki/` — you'll see an interlinked wiki with a topic index, concept pages, and a connections map.

### 4. Add a New Source Without Recompiling Everything

When you finish a new book or article, drop it into `raw/` and run ingest:

```bash
cp ~/Downloads/new-seneca-article.md ~/Documents/MyVault/kb/stoicism/raw/
kb ingest stoicism ~/Documents/MyVault/kb/stoicism/raw/new-seneca-article.md
```

`ingest` reads the new source alongside your existing wiki and updates the wiki pages to incorporate it — adding sections, extending existing ones, and creating new pages if the source covers something entirely new. Your existing pages are preserved; new material is woven in.

### 5. Ask Questions

```bash
kb query stoicism "How did Marcus Aurelius and Seneca differ in their approach to anger?"
```

The system navigates the compression pyramid — reads the topic index first, then the relevant wiki pages, and only drills into raw sources if needed. You get a structured answer with a "Sources Consulted" section.

### 6. Write Personal Notes

Create `stoicism/notes/my-reflections.md` and write whatever you want — observations, questions, disagreements with the authors, connections to your life. No special format needed.

Next time you compile, your notes are read alongside the raw sources and treated with equal weight. The wiki will reflect your thinking, not just the books.

### 7. Capture Conversation Insights

Open Claude Code inside your kb folder and have a conversation about the topic — ask questions, debate ideas, explore connections. When you're ready, just type:

```
capture
```

Claude reviews the conversation, identifies insights worth preserving, updates existing wiki pages, creates new ones for uncovered concepts, and refreshes the topic index. Your exploration becomes part of the knowledge base.

### 8. Consolidate Overlapping Pages

Over time, the LLM may create separate wiki pages for closely related concepts. When you notice overlap, merge them:

```bash
kb consolidate stoicism stoic-ethics virtue-ethics-stoic --name stoic-ethics
```

The merged page preserves all unique content from both sources. Links across your entire vault are updated automatically.

### 9. Find Gaps

```bash
kb lint stoicism
```

The linter runs both deterministic checks (stale sources, broken links, orphan pages) and an LLM-powered semantic analysis (missing concepts, contradictions between sources, suggested questions to investigate). The report is saved to `kb/reports/stoicism-lint.md`.

Use the gap analysis to guide your next reading — it tells you what's missing from your understanding.

---

## Best Practices

**Start with one topic.** Get comfortable with the compile → explore → capture cycle before expanding. One well-developed topic teaches you more than five shallow ones.

**Use `ingest` for new sources.** When you finish a new book or article, use `kb ingest` rather than recompiling the whole topic. It's faster, cheaper, and preserves the existing wiki structure.

**Write personal notes.** The more you put into `notes/`, the more the wiki reflects *your* understanding rather than just summarizing sources. Questions you write in notes get answered using the source material. Observations get woven into the synthesis.

**Lint periodically.** Run `kb lint` after a few ingestions to see what's missing. The gap analysis is your reading list — it tells you which concepts in your sources aren't covered yet, and suggests what additional material would round out the topic.

**Use capture often.** Any time you have a productive conversation about a topic in Claude, type "capture" before you leave. Those insights would otherwise be lost when the conversation ends.

**Keep topics focused.** A topic like "psychology" is too broad — you'll hit context limits and the wiki will be shallow. "cognitive-biases" or "attachment-theory" are better scopes. If a topic grows too large, split it into sub-topics.

**Customize your prompts.** The prompt templates in `kb/prompts/` control how your wiki reads. If you want more examples, a different structure, or a specific analytical lens, edit the prompts. They're plain markdown — the system just injects your sources and sends the whole thing to Claude.

**Browse in Obsidian.** The wikilink graph in Obsidian reveals connections between concepts that aren't obvious from reading pages individually. Use graph view, backlinks, and the topic index to navigate.

---

## Commands

### `kb init`

Bootstrap the `kb/` folder structure in an Obsidian vault.

```
kb init [--vault-path <path>] [--json]
```

Creates the system guide (CLAUDE.md), prompt templates, reports directory, and activity log. If `--vault-path` is omitted, prompts interactively.

### `kb compile <topic>`

Compile all raw sources for a topic into wiki pages.

```
kb compile <topic> [--model <model>] [--prompt <name>] [--json]
```

Reads everything in `<topic>/raw/` and `<topic>/notes/`, sends it to Claude with the compilation prompt, and writes structured wiki pages to `<topic>/wiki/`. Updates the master index and topic index automatically.

### `kb ingest <topic> <file>`

Integrate a single new source into an existing topic wiki.

```
kb ingest <topic> <file> [--model <model>] [--prompt <name>] [--json]
```

Reads a source file (which should already be in `<topic>/raw/`) alongside the existing wiki and updates wiki pages to incorporate the new material. Shows a per-page changelog with change percentages. Warns if any page is rewritten by more than 30%.

### `kb query <topic> <question>`

Ask a question against your knowledge base.

```
kb query <topic> <question> [--save] [--model <model>] [--prompt <name>] [--json]
```

Navigates the compression pyramid (index → wiki → raw) to answer efficiently. Use `--save` to store the answer in `<topic>/wiki/queries/` as a permanent wiki entry alongside the compiled pages.

### `kb lint <topic>`

Audit a topic for quality and completeness.

```
kb lint <topic> [--model <model>] [--prompt <name>] [--json]
```

Runs deterministic checks (staleness, broken links, orphans) plus LLM semantic analysis (gaps, contradictions, suggestions). Saves the report to `kb/reports/<topic>-lint.md`.

### `kb consolidate <topic> <pages...>`

Merge multiple wiki pages into a single comprehensive page.

```
kb consolidate <topic> <pages...> [--name <name>] [--model <model>] [--prompt <name>] [--json]
```

When the LLM has created separate wiki pages for closely related concepts (e.g., "ego", "ego-and-consciousness", "free-will-and-the-ego"), consolidate merges them into one. All unique content is preserved — only truly redundant passages are deduplicated. Wikilinks across the entire vault are rewritten so nothing breaks.

```bash
# Merge into first page name (ego.md)
kb consolidate personal-development-jung ego ego-and-consciousness free-will-and-the-ego

# Merge with a custom name
kb consolidate personal-development-jung ego ego-and-consciousness --name ego-comprehensive
```

### `kb convert <topic>`

Convert PDFs in a topic to structured markdown.

```
kb convert <topic> [--model <model>] [--force]
```

Uses an LLM to produce a `.md` file alongside each `.pdf` with section headings, enabling section-level anchor citations in the wiki. Optional — compile already extracts PDF text directly, but converted markdown gives you clickable section links in Obsidian.

### `kb validate`

Check frontmatter across all wiki pages.

```
kb validate [--json]
```

Validates that every wiki page has correct YAML frontmatter (source, compiled date, raw_sources, concepts). Reports invalid files with specific field errors.

### Common Options

| Option | Description |
|--------|-------------|
| `--model <model>` | Claude model to use (e.g., `opus`, `"opus[1m]"` for 1M context window) |
| `--prompt <name>` | Prompt template name — loads from `kb/prompts/<name>.md` |
| `--json` | Output results as JSON (for scripting) |

---

## Configuration

kb-tools stores its configuration in `.kbrc.json`, created by `kb init`:

```json
{
  "vault_path": "/path/to/your/obsidian/vault",
  "model": "claude-opus-4-6[1m]"
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `vault_path` | Yes | Absolute path to your Obsidian vault |
| `model` | No | Default Claude model. Overridden by `--model` on any command |

The CLI searches upward from your current directory to find `.kbrc.json` (like git finds `.git`), so you can run `kb` from any subdirectory.

---

## Customizing Prompts

The prompt templates in `kb/prompts/` are plain markdown files that control how the LLM processes your sources. They're copied to your vault by `kb init` and fully editable.

| Prompt | Controls |
|--------|----------|
| `compile.md` | How raw sources are synthesized into wiki pages. Defines citation format, content guidelines, page structure, linking rules. |
| `ingest.md` | How a new source is integrated into an existing wiki. Emphasizes preservation of existing content. |
| `consolidate.md` | How multiple wiki pages are merged into one. Defines content preservation rules and deduplication. |
| `query.md` | How questions are answered. Defines the compression pyramid navigation strategy. |
| `lint.md` | What the quality audit looks for. Defines gap analysis, contradiction detection, and suggestions. |

If you want your wiki to emphasize practical applications over theory, or to adopt a specific analytical framework, or to structure pages differently — edit the prompts. The system injects your sources into the prompt and sends the whole thing to Claude.

---

## License

[MIT](LICENSE)
