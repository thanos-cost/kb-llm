# Architecture Patterns

**Domain:** LLM-powered personal knowledge base compilation system
**Researched:** 2026-04-04
**Confidence:** HIGH

## Recommended Architecture

This system is a **compiler**. It follows the same structural pattern as a static site generator (Jekyll, Hugo, Gatsby) but replaces the template engine with an LLM. Raw markdown sources are "source code." Wiki pages are "build artifacts." Indexes are "manifests." The compilation state file is a "lockfile."

This analogy is not decorative -- it directly informs every architectural decision. Compilers have well-understood component boundaries, data flows, and incremental build strategies that we inherit for free.

### System Diagram

```
USER DOMAIN                         AGENT DOMAIN
(never modified by agent)           (never modified by user)

  raw/                               wiki/
  +-- {topic}/                       +-- {topic}/
  |   +-- books/                     |   +-- reference/
  |   +-- articles/                  |   |   +-- concept-a.md
  |   +-- personal/                  |   |   +-- connections.md
  |   +-- assets/                    |   +-- learning/
  |                                  |       +-- concept-a.md
  |                                  |
  |        COMPILATION PIPELINE      index/
  |        =====================     +-- master-index.md
  |                                  +-- {topic}-index.md
  |   [1. Diff]                      |
  |      |                           reports/
  |   [2. Read & Plan]               +-- query-results.md
  |      |                           +-- health-checks.md
  |   [3. Compile]                   |
  |      |                           prompts/
  |   [4. Link]                      +-- compile-reference.md
  |      |                           +-- compile-learning.md
  |   [5. Index]                     +-- query.md
  |      |                           +-- health-check.md
  |   [6. Validate]
  v      v                           .compile-state.json
  INPUT  OUTPUT ===================> (lockfile / build cache)
```

### The Compiler Metaphor

| Compiler Concept | KB Equivalent | Why It Matters |
|-----------------|---------------|----------------|
| Source files | `raw/{topic}/**/*.md` | Immutable input -- never modified by the build |
| Build artifacts | `wiki/{topic}/**/*.md` | Generated output -- fully reproducible from sources |
| Manifest/sitemap | `index/*.md` | Navigation layer -- rebuilt on every compile |
| Lockfile | `.compile-state.json` | Tracks what was compiled, with what hash, when |
| Build config | `prompts/*.md` | Instructions that control the transformation |
| Incremental build | Hash-based diffing | Only recompile changed sources |
| Linker | Wikilink resolver | Connects compiled artifacts to each other and to sources |
| Linter/validator | Health check | Post-build quality pass |

## Component Boundaries

The system has **six distinct components**, each with a clear responsibility and interface. They execute in sequence during a compile operation.

### Component 1: Diff Engine

**Responsibility:** Determine what changed since the last compile.

**Input:** `raw/{topic}/` files + `.compile-state.json`
**Output:** A changeset: list of new, modified, and deleted source files

**How it works:**
- On first compile: everything is "new" (full build)
- On subsequent compiles: compare file content hashes (SHA-256) against stored hashes in `.compile-state.json`
- A file is "modified" if its hash differs from the stored hash
- A file is "deleted" if it exists in state but not on disk
- A file is "new" if it exists on disk but not in state

**State file structure (`.compile-state.json`):**
```json
{
  "version": 1,
  "last_compile": "2026-04-04T10:30:00Z",
  "topics": {
    "topic-name": {
      "sources": {
        "raw/topic-name/books/book-a.md": {
          "hash": "sha256:abc123...",
          "compiled_at": "2026-04-04T10:30:00Z",
          "contributed_to": [
            "wiki/topic-name/reference/concept-a.md",
            "wiki/topic-name/reference/concept-b.md"
          ]
        }
      },
      "prompt_hash": {
        "compile-reference": "sha256:def456...",
        "compile-learning": "sha256:ghi789..."
      }
    }
  }
}
```

**Critical design choice:** The state file also tracks which prompt was used. If the prompt changes, all wiki pages compiled with that prompt are invalidated (like changing your compiler version forces a full rebuild).

**Boundary:** This component never reads wiki files. It only compares raw source hashes against stored state.

| Communicates With | Direction | What |
|-------------------|-----------|------|
| File system (`raw/`) | Reads | Source file listing and content hashes |
| `.compile-state.json` | Reads | Previous compilation state |
| Read & Plan (Component 2) | Outputs to | Changeset of files to process |

---

### Component 2: Reader & Planner

**Responsibility:** Read the changed source files and determine what wiki pages need to be created, updated, or removed.

**Input:** Changeset from Diff Engine + existing wiki structure
**Output:** A compilation plan: ordered list of operations

**How it works:**
- Reads the full content of new/modified source files
- Reads the relevant compile prompt from `prompts/`
- Examines existing wiki pages (via frontmatter `raw_sources` field) to determine which wiki pages reference modified sources
- Produces a plan:
  - **Create**: New concepts extracted from new sources -> new wiki pages
  - **Update**: Existing wiki pages whose source material changed -> recompile
  - **Delete**: Wiki pages whose only sources were deleted -> remove
  - **Skip**: Wiki pages unaffected by the changeset -> leave untouched

**Why this is a separate component:** The LLM needs to see ALL changed sources together to make intelligent decisions about concept boundaries. A source about "attention mechanisms" might spawn one wiki page or three, depending on depth. This planning step is where that decision happens.

**Boundary:** This component reads raw files and wiki frontmatter but does not write anything.

| Communicates With | Direction | What |
|-------------------|-----------|------|
| File system (`raw/`) | Reads | Full content of changed source files |
| File system (`wiki/`) | Reads | Frontmatter of existing wiki pages |
| File system (`prompts/`) | Reads | Compilation prompt |
| Compile (Component 3) | Outputs to | Ordered compilation plan |

---

### Component 3: Compiler (LLM Core)

**Responsibility:** Transform raw source content into structured wiki pages according to the compilation prompt.

**Input:** Compilation plan + source content + compile prompt
**Output:** Raw wiki page content (markdown with frontmatter, before link resolution)

**How it works:**
- For each operation in the plan, sends source content + prompt to the LLM
- LLM produces structured markdown with:
  - YAML frontmatter (source, view, compiled date, raw_sources, concepts)
  - Body content organized by the prompt's instructions
  - Placeholder wikilinks (concept names, not yet validated against existing pages)
- Processes one topic at a time to stay within context window limits

**Design constraint:** This is the expensive component (LLM tokens). Everything before it exists to minimize how often it runs. Everything after it adds structure that the LLM doesn't need to worry about.

**Boundary:** This component receives pre-read content and produces raw output. It does not read from or write to the filesystem directly -- it is a pure transformation.

| Communicates With | Direction | What |
|-------------------|-----------|------|
| Read & Plan (Component 2) | Receives from | Source content + compilation plan |
| Prompts | Receives from | Compilation instructions |
| Link Resolver (Component 4) | Outputs to | Raw wiki page content with unresolved links |

---

### Component 4: Link Resolver

**Responsibility:** Validate and resolve all wikilinks in compiled output.

**Input:** Raw wiki pages from Compiler + full file inventory
**Output:** Wiki pages with validated, correctly-formatted wikilinks

**How it works:**
- Scans each compiled page for `[[wikilink]]` references
- Resolves each link against the file inventory using Obsidian's resolution rules:
  1. Exact filename match (case-insensitive, ignoring `.md`)
  2. Normalized match (spaces/hyphens/underscores equivalent)
  3. Shortest distinguishing path (only add folder prefix when ambiguous)
- For wiki-to-raw links: validates the raw source exists, formats as `[[raw/topic/books/book-a|Display Name]]`
- For wiki-to-wiki links: validates target wiki page exists or is being created in this compile
- For cross-topic links: uses full path `[[wiki/other-topic/reference/concept]]`
- Flags unresolvable links for the validation step rather than silently dropping them

**Why this is separate from the Compiler:** Link resolution requires knowledge of the entire file inventory, not just the current topic. Separating it means the LLM can focus on content quality while a deterministic process handles link correctness.

**Boundary:** This component modifies wiki page content but does not create or delete pages.

| Communicates With | Direction | What |
|-------------------|-----------|------|
| Compiler (Component 3) | Receives from | Raw wiki pages with unresolved links |
| File system (full vault) | Reads | Complete file inventory for resolution |
| Index Generator (Component 5) | Outputs to | Finalized wiki pages ready to write |

---

### Component 5: Index Generator

**Responsibility:** Write finalized wiki pages to disk and rebuild indexes.

**Input:** Finalized wiki pages + existing index state
**Output:** Written wiki files + updated topic indexes + updated master index

**How it works:**
- Writes each finalized wiki page to `wiki/{topic}/{view}/`
- Reads all wiki pages for the topic to build `index/{topic}-index.md`:
  - List of all concepts with one-line summaries
  - Key wikilinks for navigation
  - Source count and last-compiled date
  - Concept tags aggregated from frontmatter
- Reads all topic indexes to rebuild `index/master-index.md`:
  - List of all topics with concept counts
  - Cross-topic connections
  - Overall freshness indicator
- Index files use a consistent, parseable format so the Query operation can navigate them efficiently

**Design principle:** Indexes are always fully regenerated for the affected topic (not incrementally patched). They are cheap to produce and critical to get right. A stale index is worse than a slow rebuild.

**Boundary:** This is the only component that writes to the filesystem (besides the state updater in Component 6).

| Communicates With | Direction | What |
|-------------------|-----------|------|
| Link Resolver (Component 4) | Receives from | Finalized wiki pages |
| File system (`wiki/`, `index/`) | Writes | Wiki pages and index files |
| Validator (Component 6) | Outputs to | Signal that writing is complete |

---

### Component 6: Validator & State Updater

**Responsibility:** Verify the compile output and update the compilation state.

**Input:** The compile results + file system state
**Output:** Updated `.compile-state.json` + validation report

**How it works:**
- **Link validation:** Checks that all wikilinks in written wiki pages resolve to existing files
- **Frontmatter validation:** Checks that every wiki page has required frontmatter fields (`source: agent`, `view`, `compiled`, `raw_sources`, `concepts`)
- **Orphan detection:** Identifies wiki pages not referenced by any index
- **State update:** Writes new hashes, timestamps, and contribution maps to `.compile-state.json`
- Reports warnings but does not block (a broken link is logged, not fatal)

**Boundary:** This component reads the final output and writes only to the state file.

| Communicates With | Direction | What |
|-------------------|-----------|------|
| File system (`wiki/`, `index/`) | Reads | Written output for validation |
| `.compile-state.json` | Writes | Updated compilation state |
| User (terminal output) | Outputs to | Validation report / warnings |

---

## Data Flow

### Compile Operation (Primary Flow)

```
User: "Compile topic X using reference prompt"
                    |
                    v
    [1. DIFF ENGINE] -----> reads raw/X/ + .compile-state.json
          |                 outputs: changeset {new: [...], modified: [...], deleted: [...]}
          |
          | (if changeset is empty, stop here: "Nothing to compile")
          |
          v
    [2. READER & PLANNER] ---> reads changed source files + wiki frontmatter
          |                    outputs: compilation plan [{create: ...}, {update: ...}]
          |
          v
    [3. COMPILER (LLM)] -----> sends source content + prompt to LLM
          |                    outputs: raw wiki pages (markdown + frontmatter)
          |
          v
    [4. LINK RESOLVER] ------> scans for [[wikilinks]], resolves against file inventory
          |                    outputs: wiki pages with validated links
          |
          v
    [5. INDEX GENERATOR] ----> writes wiki pages, rebuilds topic + master indexes
          |                    outputs: files on disk
          |
          v
    [6. VALIDATOR] ----------> checks links, frontmatter, orphans; updates state
                               outputs: .compile-state.json + report
```

### Query Operation (Read Flow)

```
User: "What does my kb say about X?"
                    |
                    v
    [Read master-index.md] --> identify relevant topics
          |
          v
    [Read {topic}-index.md] --> identify relevant wiki pages
          |
          v
    [Read wiki pages] --> answer if sufficient
          |
          | (if not sufficient)
          v
    [Follow [[wikilinks]] to related concepts]
          |
          | (if specifics needed)
          v
    [Drill to raw sources via [[raw/...]] links]
          |
          v
    [Compose answer] --> optionally save to reports/
```

### Health Check Operation (Audit Flow)

```
User: "Audit topic X"
                    |
                    v
    [Read topic index + all wiki pages for X]
          |
          v
    [Read raw sources for X]
          |
          v
    [LLM analysis: gaps, contradictions, staleness]
          |
          v
    [Write report to reports/]
```

### Information Flow Between Interfaces

```
                  Claude Code                    Obsidian
                  (engine)                       (browser)
                     |                              |
          compile    |                              |
          health-check                              |
          query      |                              |
                     |                              |
                     v                              v
              +------+------+               +------+------+
              | Reads raw/  |               | Reads       |
              | Writes wiki/|    shared     | everything  |
              | Writes index|<-- files -->  | User edits  |
              | Writes reports              | only raw/   |
              | Writes state|               | Graph view  |
              +-------------+               +-------------+
                     |                              |
                     |       Claude Cowork          |
                     |       (reading room)         |
                     |            |                 |
                     |      query |                 |
                     |      report|                 |
                     |            v                 |
                     |     +------+------+          |
                     |     | Reads wiki/ |          |
                     +---->| Reads index/|<---------+
                           | Writes reports
                           +-------------+
```

## Patterns to Follow

### Pattern 1: Immutable Input, Generated Output

**What:** Raw sources are never modified by the system. Wiki pages are fully regenerated from sources on each compile (for affected pages). This is the same principle behind functional builds in Nix/Bazel.

**When:** Always. This is the foundational invariant.

**Why:** If the output is always reproducible from the input + prompt, you can safely delete all wiki pages and recompile from scratch. This makes the system self-healing and eliminates an entire class of state corruption bugs.

**Implementation:**
```
raw/  --> NEVER written by agent (read-only)
wiki/ --> ALWAYS written by agent (generated output)
```

### Pattern 2: Content-Addressed Caching (Hash-Based Diffing)

**What:** Use SHA-256 hashes of file content to detect changes, not modification timestamps.

**When:** Every incremental compile.

**Why:** Timestamps are unreliable (file syncs, copy operations, editor saves without changes). Content hashing guarantees that "changed" means "actually different content." This is how Git, Docker, and Turborepo all solve the same problem.

**Implementation:**
```
hash = SHA-256(file_content)
if hash == stored_hash:
    skip (no change)
else:
    mark as modified, recompile
```

### Pattern 3: Prompt-as-Config Invalidation

**What:** When a compilation prompt changes, all wiki pages compiled with that prompt are invalidated and must be recompiled.

**When:** User edits a file in `prompts/`.

**Why:** The prompt is part of the transformation function. If `compile-reference.md` changes, every reference wiki page was compiled with a stale prompt. This mirrors how changing a compiler flag forces recompilation.

**Implementation:**
Store a hash of each prompt in `.compile-state.json`. On compile, check if prompt hash changed. If yes, invalidate all pages compiled with that prompt.

### Pattern 4: Hierarchical Index Rebuilds

**What:** Topic indexes are fully regenerated on every compile of that topic. Master index is regenerated from topic indexes.

**When:** After every successful compile.

**Why:** Incremental index patching is fragile and error-prone. Indexes are small (the whole point of the compression pyramid) so full regeneration is cheap. A stale or inconsistent index breaks the query flow.

**Implementation:**
```
compile topic X
  --> regenerate index/X-index.md from wiki/X/**
  --> regenerate index/master-index.md from all index/*-index.md
```

### Pattern 5: Bidirectional Traceability via Frontmatter

**What:** Every wiki page's frontmatter lists its source files (`raw_sources`). The compile state tracks which wiki pages each source contributed to (`contributed_to`).

**When:** Always -- enforced by the Validator.

**Why:** Forward traceability (source -> wiki) enables incremental compilation: "this source changed, so these wiki pages need recompiling." Backward traceability (wiki -> source) enables auditing: "where did this claim come from?"

### Pattern 6: Separation of Expensive and Cheap Operations

**What:** Structure the pipeline so the LLM (expensive) does minimal work, and deterministic code (cheap) handles everything else.

**When:** Architecture design principle.

**Why:** LLM calls cost tokens and time. The diff engine, link resolver, index generator, and validator are all deterministic operations that don't need an LLM. Only the Compiler (Component 3) and the Planner (part of Component 2) require LLM intelligence.

```
Cheap (deterministic):  Diff, Link Resolution, Index Generation, Validation
Expensive (LLM):        Planning, Compilation, Health Checks, Queries
```

## Anti-Patterns to Avoid

### Anti-Pattern 1: LLM-Generated Links Without Validation

**What:** Trusting the LLM to produce correct wikilinks without a deterministic validation pass.

**Why bad:** LLMs hallucinate filenames. A link to `[[attention-mechanisms]]` might reference a page that doesn't exist, or might need to be `[[wiki/nlp/reference/attention-mechanisms]]` to resolve correctly in Obsidian. If links are broken, the entire navigation and query system fails.

**Instead:** Let the LLM produce concept-name links (its strength), then run a deterministic link resolver that validates every link against the actual file inventory.

### Anti-Pattern 2: Monolithic Compilation (Process Everything Every Time)

**What:** Reading and recompiling all raw sources on every compile, regardless of what changed.

**Why bad:** A topic with 100 sources at ~2,000 words each is 200,000 words of input. At ~$15/M input tokens, a full recompile costs roughly $3-5 and takes 5-10 minutes. This adds up fast during iterative knowledge building.

**Instead:** Hash-based diffing to identify only changed sources. Only recompile the wiki pages affected by those changes.

### Anti-Pattern 3: Wiki Editing by User

**What:** Allowing the user to manually edit files in `wiki/` or `index/`.

**Why bad:** The next compile will overwrite their changes. This creates a confusing state where some wiki content is user-authored and some is generated, with no way to distinguish them. It breaks the "generated output is reproducible" invariant.

**Instead:** If the user wants to add their own commentary, they write in `raw/{topic}/personal/`. Their notes become input to the next compile, and their insights get woven into the wiki by the LLM.

### Anti-Pattern 4: Real-Time File Watching

**What:** Automatically triggering recompilation when raw source files change.

**Why bad:** (1) Users frequently save partial work -- triggering a compile mid-edit wastes tokens. (2) Batch operations (dropping 20 articles at once) would trigger 20 compiles. (3) It removes user control over when to spend tokens.

**Instead:** User-triggered batch compilation. The user says "compile topic X" when they're ready. The diff engine figures out what changed.

### Anti-Pattern 5: Storing Compilation State in Wiki Files

**What:** Using wiki page frontmatter as the sole record of compilation state.

**Why bad:** If you need to figure out "what changed since last compile?", you'd have to read the frontmatter of every wiki page and cross-reference it with every raw source. This is O(wiki_pages * raw_sources) instead of a single state file lookup.

**Instead:** Keep a dedicated `.compile-state.json` that maps source file hashes to compile timestamps and output files. This is the single source of truth for incremental builds.

## Suggested Build Order

Components have clear dependencies. Build them in this order:

```
Phase 1: Foundation
  +-- Folder structure (raw/, wiki/, index/, prompts/, reports/)
  +-- README.md (skill file)
  +-- Compile state file format (.compile-state.json)
  +-- Frontmatter schema definition

Phase 2: Core Pipeline (MVP)
  +-- Diff Engine (depends on: folder structure, state file)
  +-- Compiler / LLM transformation (depends on: prompts)
  +-- Basic link generation (inline with compiler, no resolver yet)
  +-- Index Generator (depends on: compiled wiki pages)
  +-- State Updater (depends on: all above completing)

Phase 3: Incremental & Quality
  +-- Reader & Planner as explicit step (depends on: diff engine)
  +-- Link Resolver as separate pass (depends on: compiler output)
  +-- Validator (depends on: written output)
  +-- Prompt invalidation (depends on: state file tracking prompt hashes)

Phase 4: Operations
  +-- Query flow (depends on: indexes existing)
  +-- Health checks (depends on: wiki + raw sources existing)
  +-- Report export (depends on: query/health-check producing output)

Phase 5: Dual Views
  +-- Learning view compilation (depends on: core pipeline working)
  +-- View-specific index entries
  +-- Cross-view linking
```

**Rationale for this ordering:**
1. **Foundation first** because everything depends on folder conventions and file formats
2. **Core pipeline as MVP** because you can't test anything without end-to-end compilation working, even if rough
3. **Incremental & Quality third** because these are optimizations on a working pipeline -- you need the pipeline to exist before you can optimize it
4. **Operations fourth** because query and health-check consume the wiki that compilation produces
5. **Dual views last** because they are a second compile prompt applied to the same pipeline -- once the pipeline works for reference view, learning view is just a different prompt

## Scalability Considerations

| Concern | Small (< 20 sources) | Medium (20-100 sources) | Large (100+ sources) |
|---------|----------------------|-------------------------|----------------------|
| Compile time | < 2 min, full rebuild fine | 5-15 min full, < 3 min incremental | 20+ min full, incremental essential |
| Token cost | ~$0.50 full rebuild | ~$2-5 full rebuild | ~$10-20 full rebuild |
| Context window | All sources fit in one pass | May need batching by concept | Must batch; planner becomes critical |
| Index complexity | Single flat list | Categorized list | Hierarchical with sub-topic splits |
| Link resolution | Trivial (few pages) | Manageable (< 100 pages) | Needs file inventory caching |
| State file size | < 1 KB | < 10 KB | < 100 KB (still trivial) |

**The context window is the real scaling constraint.** At ~200K token context windows, a topic with 100 sources averaging 2,000 words each pushes ~400K words, which exceeds the window. The Planner must batch sources by concept cluster, and the Compiler processes one batch at a time. This is why the Planner is a separate component -- at small scale it's trivial, but at large scale it becomes the critical orchestration layer.

## Sources

- [Karpathy's LLM Knowledge Base architecture (VentureBeat)](https://venturebeat.com/data/karpathy-shares-llm-knowledge-base-architecture-that-bypasses-rag-with-an)
- [Karpathy's original post summary (DeepakNess)](https://deepakness.com/raw/llm-knowledge-bases/)
- [Karpathy method deep-dive (AntiGravity Codes)](https://antigravity.codes/blog/karpathy-llm-knowledge-bases)
- [Obsidian wikilink resolution rules](https://gist.github.com/dhpwd/9bb86c53b69cb63e09ccca42e3bf924c)
- [Obsidian internal links and backlinks (DeepWiki)](https://deepwiki.com/obsidianmd/obsidian-help/4.2-internal-links-and-graph-view)
- [Incremental build architecture (Gradle docs)](https://docs.gradle.org/current/userguide/incremental_build.html)
- [Incremental compilation architecture (Medium)](https://medium.com/@sohail_saifii/the-build-system-architecture-that-achieves-true-incremental-compilation-7e169c25c0a5)
- [Static site generator pipeline patterns (Smashing Magazine)](https://www.smashingmagazine.com/2016/08/using-a-static-site-generator-at-scale-lessons-learned/)
- [YAML frontmatter for metadata (MADR)](https://adr.github.io/madr/decisions/0013-use-yaml-front-matter-for-meta-data.html)
- [Claude Code overview](https://code.claude.com/docs/en/overview)
