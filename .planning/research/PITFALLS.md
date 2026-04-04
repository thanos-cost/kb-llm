# Pitfalls Research

**Domain:** LLM-powered personal knowledge base with markdown compilation, Obsidian integration
**Researched:** 2026-04-04
**Confidence:** HIGH (domain-specific, multi-source verified)

## Critical Pitfalls

### Pitfall 1: Hallucinated Wikilinks (Phantom Link Syndrome)

**What goes wrong:**
The LLM generates `[[wikilinks]]` to pages that do not exist in the vault, or misspells page names so the link resolves to nothing. These phantom links silently pollute the graph view, create dangling references, and -- worst of all -- persist into future compilation runs where the LLM sees them as "established" connections and builds upon them. Over time, the wiki develops a false topology where concepts appear connected but the links lead nowhere.

**Why it happens:**
LLMs are fundamentally non-deterministic text generators. They will confidently produce a `[[Concept Name]]` that feels right but doesn't match any actual file. This is especially likely when compiling across multiple topics where the LLM has partial knowledge of existing pages. The LLM doesn't have a live directory listing of the vault -- it only knows what you put in its context window.

**How to avoid:**
- Pass an explicit list of existing wiki page names into the compilation prompt. The LLM should only link to pages on this list or flag new page candidates separately.
- Implement a post-compilation validation step that checks every `[[wikilink]]` against actual files in the vault. Flag orphan links before writing files.
- Use Obsidian's CLI `unresolved` command to detect broken links after compilation.
- In prompts, instruct: "Only create wikilinks to pages that exist in the provided page list. If a concept deserves a page that doesn't exist yet, note it in a `## Suggested New Pages` section instead of linking to it."

**Warning signs:**
- Obsidian graph view shows many unlinked nodes or red/broken link indicators
- `unresolved` link count grows after each compilation run
- Health checks find links pointing to nonexistent pages
- LLM starts referencing concepts in wiki prose that have no corresponding wiki page

**Phase to address:**
Core compile pipeline (Phase 1). This must be solved before the first wiki page is written. The validation layer is part of the compile pipeline, not an afterthought.

---

### Pitfall 2: Context Window Overload on Large Topics

**What goes wrong:**
As a topic grows beyond ~50 raw sources, stuffing all raw content into a single compilation prompt exceeds useful context limits. Research shows that once context exceeds roughly 100k tokens, models begin repeating actions from their history rather than synthesizing new strategies. The "Lost in the Middle" effect means information in the middle of the prompt is ignored or weighted less than information at the beginning or end. The wiki output degrades: key concepts from middle-positioned sources get omitted, cross-references become inconsistent, and the LLM starts hallucinating to fill gaps it can't see.

**Why it happens:**
The natural instinct is "more context = better output." The compression pyramid design (indexes at 1%, wikis at 10-15%, raw at 100%) is meant to prevent this, but the initial compilation of a large topic from raw sources must process the full raw content at least once. Without a strategy for chunking the initial compilation, the LLM hits the ceiling.

**How to avoid:**
- Compile in chunks: process 5-10 raw sources per compilation pass, then run a merge/synthesis pass over the partial wiki outputs. This is slower but produces dramatically better results.
- For the merge pass, feed the LLM the partial wiki outputs (already at ~10-15% compression) rather than re-reading raw sources.
- Set explicit topic size thresholds in configuration: small (<50 sources) compiles directly, medium (50-150) uses chunked compilation, large (150+) must split into sub-topics first.
- Prioritize source ordering -- put the most important/recent sources at the beginning and end of the context, not the middle.

**Warning signs:**
- Wiki pages that seem to only reference the first and last few raw sources
- Concepts mentioned in raw sources but absent from wiki output
- LLM producing generic summaries instead of specific, source-grounded content
- Compilation taking unusually long or hitting API token limits

**Phase to address:**
Compile pipeline architecture (Phase 1 design, Phase 2 implementation). The chunking strategy is an architectural decision that must be designed upfront. Retrofitting it later means recompiling everything.

---

### Pitfall 3: Compilation Non-Determinism (The "Recompile Roulette")

**What goes wrong:**
Running the same compilation prompt on the same raw sources produces different wiki output each time. Page structure changes, wikilinks appear or disappear, sections get reordered, and concepts get different names. This makes incremental compilation nearly impossible because you cannot diff old output against new output to determine what actually changed. It also makes health checks unreliable -- a "change" detected between runs might be LLM variance, not a real content update.

**Why it happens:**
LLMs are inherently non-deterministic. Even with temperature=0, floating-point arithmetic differences across GPU batches can cause divergence. One study showed the exact same prompt on two GPU types yielded different token probabilities, causing text to diverge after a few words. For a system that treats compiled output as persistent state, this variance is poisonous.

**How to avoid:**
- Design for non-determinism rather than fighting it. Accept that re-running compilation will produce different text, and build systems that tolerate this.
- Use structural anchors in prompts: specify exact section headings, exact frontmatter fields, and the order of sections. The structure should be deterministic even if prose varies.
- For incremental compilation, never recompile existing content unless raw sources have actually changed. Use file modification timestamps or checksums to detect real changes.
- Implement semantic diffing rather than text diffing when comparing compilation runs -- check whether the same concepts and links exist, not whether the exact words match.
- Set temperature to 0 and use a fixed seed where the API supports it (reduces but does not eliminate variance).

**Warning signs:**
- Running the same compile twice produces noticeably different output
- Git diffs after recompilation show massive changes despite no new sources
- Incremental compilation keeps "updating" pages that haven't actually changed
- Health checks flag issues that disappear on the next run

**Phase to address:**
Compile pipeline (Phase 1). The prompt template and output format must enforce structural consistency from day one. Incremental compilation logic (Phase 2) depends on this being solved.

---

### Pitfall 4: Frontmatter Schema Drift

**What goes wrong:**
Over time, the frontmatter across wiki pages becomes inconsistent. Some pages have `compiled_date`, others have `date_compiled`. Some list raw sources as `sources: [file1, file2]`, others as `raw_sources: file1, file2`. Some use ISO dates, others use human-readable dates. Concepts get tagged inconsistently (`machine-learning` vs `machine_learning` vs `Machine Learning`). This drift makes programmatic queries unreliable, breaks any tooling that depends on frontmatter structure, and undermines the entire indexing system.

**Why it happens:**
LLMs don't maintain state between compilation runs. Each run is a fresh start. Unless the prompt explicitly specifies every frontmatter field name, type, and format, the LLM will vary its output. Subtle prompt changes during iteration compound the problem -- you fix one field name in the prompt template, but all previously compiled pages still use the old name. YAML is also finicky: unquoted wikilinks in frontmatter broke in Obsidian 1.4+, CRLF line endings in frontmatter cause agent loading failures, and formatting tools can scramble frontmatter structure.

**How to avoid:**
- Define a frontmatter schema as a strict contract. Document every field name, type, format, and whether it's required or optional. Put this schema in the prompt template.
- Include a concrete frontmatter example in every compilation prompt -- LLMs follow examples more reliably than abstract specifications.
- Implement post-compilation frontmatter validation that checks every generated file against the schema before writing it to disk.
- When updating the schema, run a migration script across all existing wiki pages. Never leave old and new formats coexisting.
- Always quote wikilinks in YAML frontmatter values (Obsidian 1.4+ requirement).
- Normalize line endings to LF in all generated files.

**Warning signs:**
- Obsidian search/filter by frontmatter fields returns incomplete results
- Index generation fails or produces inconsistent output
- Different wiki pages use different field names for the same concept
- YAML parsing errors when reading generated files programmatically

**Phase to address:**
Foundation/scaffolding (Phase 1). The frontmatter schema must be defined before any compilation happens. Validation should be part of the compile pipeline from the start.

---

### Pitfall 5: Incremental Compilation Cascade Failures

**What goes wrong:**
When a raw source is updated or a new source is added, the incremental compilation correctly recompiles the directly affected wiki page. But it fails to propagate changes to other wiki pages that reference the affected concepts. Page A links to Page B which summarizes a concept from the updated source -- Page B is now stale but the system doesn't know it. Over time, the wiki develops "staleness pockets" where some pages reflect current sources while others contain outdated information. Index pages become especially vulnerable since they aggregate information from multiple wiki pages.

**Why it happens:**
True dependency tracking across a wiki is a graph problem. When raw source X changes, you need to know: which wiki page(s) does X feed into? Which other wiki pages link to those pages? Which index entries reference those pages? Without a dependency graph, you either recompile everything (expensive) or recompile too little (stale).

**How to avoid:**
- Build a dependency manifest that maps raw sources to wiki pages and wiki pages to each other via their wikilinks. Store this as a JSON or YAML file that gets updated on every compilation.
- On incremental compilation, walk the dependency graph one level out: recompile the directly affected page, then re-validate (not necessarily recompile) pages that link to it.
- For index pages, always regenerate indexes after any wiki page changes -- they're cheap to regenerate since they're summaries of summaries.
- Accept that "perfect incrementality" is not achievable. Design for "good enough" incrementality with periodic full recompilation as a maintenance operation.
- Track source file checksums rather than timestamps to detect genuine content changes vs. mere file touches.

**Warning signs:**
- Wiki pages contradict each other on the same concept
- Index pages list information that no longer exists in the underlying wiki pages
- Health checks flag the same staleness issues repeatedly
- Users find outdated information that should have been updated

**Phase to address:**
Incremental compilation (Phase 2-3). The dependency manifest should be designed in Phase 1 even if incremental compilation is implemented later.

---

### Pitfall 6: Token Cost Explosion from Naive Recompilation

**What goes wrong:**
Full recompilation of a large topic (150+ sources, 400k+ words) costs significant money in API tokens. Output tokens cost 4-8x more than input tokens. If the system recompiles aggressively -- on every new source addition, on every health check, on every minor edit -- costs spiral. A topic with 400k words of raw sources could cost $5-20+ per full recompilation depending on the model. With 10 topics, a single "recompile all" pass could cost $50-200.

**Why it happens:**
The output-to-input pricing gap is the killer. The compression pyramid means the LLM reads 400k words of raw sources (input) and writes ~40-60k words of wiki (output). The output tokens are the expensive part, and wiki compilation is output-heavy by nature. Without incremental compilation, every change triggers a full recompilation cycle.

**How to avoid:**
- Implement incremental compilation as a first-class feature, not an optimization. Only recompile what changed.
- Use prompt caching (Anthropic supports this) to reduce input costs when context is similar across runs. Cached input tokens cost ~10% of standard input tokens.
- For health checks and linting, use a cheaper/faster model (Claude Haiku or Sonnet) that reads wiki output and flags issues, then only use the full model (Opus) for actual recompilation.
- Track token usage per compilation run and set budget alerts. Log input/output token counts for every API call.
- Consider chunked compilation where each chunk produces partial output -- this lets you recompile only the chunks affected by source changes.

**Warning signs:**
- API bills increasing faster than source count
- Full recompilation taking more than a few minutes
- Users avoiding adding new sources because it triggers expensive recompilation
- No visibility into per-topic or per-operation token costs

**Phase to address:**
Cost monitoring from Phase 1 (logging). Incremental compilation in Phase 2. Model routing (cheap model for checks, expensive model for compilation) in Phase 2-3.

---

### Pitfall 7: Prompt Template Fragility

**What goes wrong:**
The system relies on carefully crafted prompt templates for compilation, health checks, indexing, and querying. A small change to a prompt template -- reordering instructions, changing a few words, updating an example -- produces dramatically different output. Templates that work for small topics fail on large ones. Templates tuned for one model version break on the next. The system becomes a house of cards where nobody dares touch the prompts.

**Why it happens:**
LLMs are exquisitely sensitive to prompt phrasing, ordering, and formatting. Research shows that simply reordering instructions can change output quality significantly. Prompt engineering is inherently empirical -- you can't predict the effect of changes without testing. The compile pipeline has multiple prompt templates (compilation, indexing, health check, query), and changes to one can have ripple effects on others.

**How to avoid:**
- Version control prompt templates alongside code. Every template change gets a commit with rationale.
- Build a small test suite of "golden" compilations: 2-3 representative topics where you know what good output looks like. Run these after every prompt change.
- Keep prompt templates modular: separate the structural instructions (section headings, frontmatter format, link format) from the content instructions (what to emphasize, how to synthesize). Structural instructions should rarely change.
- Pin model versions in configuration. When upgrading models, re-test all templates before switching.
- Document what each part of the prompt does and why it's there. Future-you won't remember why that one sentence about "avoiding bullet point lists in the overview section" exists.

**Warning signs:**
- Fear of changing prompts because "it works and we don't know why"
- Different topics producing wildly different output quality from the same template
- Prompt templates growing longer and more complex over time with accumulated workarounds
- Model version upgrades breaking compilation output

**Phase to address:**
Prompt template design (Phase 1). Test suite for templates should be built alongside the templates, not retroactively.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Skipping frontmatter validation | Faster compilation loop | Schema drift makes indexes unreliable, requires manual cleanup of hundreds of files | Never -- validation is cheap and prevents expensive cleanup |
| Full recompilation instead of incremental | Simpler implementation, guaranteed freshness | Token costs scale linearly with content, becomes prohibitively expensive at 50+ sources per topic | MVP only, with explicit plan to add incrementality in Phase 2 |
| Hardcoding file paths in prompts | Works immediately on your machine | Breaks on any other machine, makes vault relocation impossible | Never -- use relative paths from vault root |
| No dependency tracking between pages | Simpler compilation pipeline | Stale pages accumulate silently, health checks miss inconsistencies | MVP only, but design the manifest format in Phase 1 |
| Storing compiled output without source checksums | Fewer moving parts | Cannot determine if recompilation is needed, either recompile everything or nothing | Never -- checksums are trivial to implement and essential for incrementality |
| Using the LLM to generate the page filename | One less thing to specify | Inconsistent naming, broken links when the LLM picks a different name on recompilation | Never -- derive filenames deterministically from topic/concept name |

## Integration Gotchas

Common mistakes when connecting components of this system.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Obsidian vault file writes | Writing files directly with Python/Node without Obsidian knowing, causing stale index | Write files directly (Obsidian watches filesystem), but be aware the index may lag. For moves/renames, use Obsidian CLI to preserve wikilinks. For bulk writes of new files, direct filesystem writes are fine since there are no existing links to break. |
| Wikilinks in YAML frontmatter | Using unquoted `[[wikilinks]]` in frontmatter values | Always quote wikilinks in YAML: `sources: "[[raw/file1]]"` or use array syntax with quoted strings. Obsidian 1.4+ requires this. |
| Claude API prompt caching | Assuming prompt caching works automatically | Structure prompts so the static portion (system prompt, template, page list) comes first and the variable portion (raw source content) comes last. Caching only works on prefix matches. |
| Obsidian graph view | Expecting graph view to update in real-time after programmatic writes | Graph view updates on file change detection, but may need a vault reload for large batch writes. Build in a "reload vault" step or notification after bulk compilation. |
| File naming with special characters | Using characters like `/`, `\`, `:`, `|` in filenames derived from concept names | Sanitize concept names to filesystem-safe characters. Replace special chars with hyphens. Obsidian treats filenames as identifiers. |
| CRLF vs LF line endings | Generating files with mixed line endings on Windows | Always normalize to LF. CRLF in YAML frontmatter causes parsing failures in some tools. |

## Performance Traps

Patterns that work at small scale but fail as the knowledge base grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Passing full page list in every prompt | Compilation slows, token costs rise | Only pass page names relevant to the current topic plus a global "core concepts" list | >200 total wiki pages across all topics |
| Reading all raw sources per compilation | API timeouts, context overflow | Chunk raw sources, compile iteratively, use indexes for context | >50 raw sources per topic (~100k tokens) |
| Regenerating all indexes on every change | Compilation takes minutes, costs multiply | Only regenerate indexes for affected topics; use dependency manifest | >10 topics with 30+ sources each |
| Storing compilation state only in frontmatter | Parsing hundreds of files to determine what needs recompiling | Maintain a separate compilation manifest (JSON) with checksums and timestamps | >100 total wiki pages |
| No caching of LLM responses | Identical recompilation requests cost full price every time | Implement prompt caching (Anthropic native) and result caching (local) | Any scale -- this should be built from day one |

## UX Pitfalls

User experience mistakes specific to this knowledge base system.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Compilation runs silently with no progress feedback | User doesn't know if it's working, stuck, or failed; might trigger it again | Show progress: "Compiling source 3/12 for topic X..." with elapsed time and token count |
| Health check reports are too verbose | User ignores them because they're walls of text | Summarize: "3 issues found: 2 stale references, 1 missing link. Run `fix` to resolve." |
| No way to preview compilation before writing | User discovers bad output only after it overwrites good content | Compile to a staging area first, show diff, let user approve before overwriting |
| Compilation errors leave partial output | Half-written pages with missing sections, broken frontmatter | Atomic writes: compile to temp files, validate, then move to final location |
| No undo for compilation | User can't revert a bad compilation run | Keep one version of previous compilation output (or rely on git) |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **Compile pipeline:** Often missing wikilink validation -- verify every `[[link]]` resolves to an actual file
- [ ] **Frontmatter:** Often missing schema validation -- verify field names, types, and formats match the schema
- [ ] **Indexes:** Often missing bidirectional consistency -- verify index entries match actual wiki page content and vice versa
- [ ] **Incremental compilation:** Often missing cascade detection -- verify that pages linking to a recompiled page are checked for staleness
- [ ] **Wikilinks:** Often missing case sensitivity handling -- `[[Machine Learning]]` and `[[machine learning]]` might resolve differently depending on OS (macOS is case-insensitive, Linux is not)
- [ ] **Health checks:** Often missing the check for orphaned wiki pages that no raw source maps to (zombie pages from deleted sources)
- [ ] **Query flow:** Often missing fallback behavior -- what happens when the index doesn't have the answer and the wiki doesn't either? The system should say "not found" rather than hallucinate.
- [ ] **Raw source protection:** Often missing write-protection verification -- verify the system truly never modifies files in `raw/`

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Hallucinated wikilinks | LOW | Run `unresolved` link scan, delete or fix broken links, recompile affected pages |
| Context window overflow | LOW | Recompile the affected topic using chunked strategy; no data loss since raw sources are untouched |
| Frontmatter schema drift | MEDIUM | Write a migration script to normalize all frontmatter to current schema; revalidate indexes |
| Compilation non-determinism | LOW | Recompile affected pages with fixed structural prompts; previous output serves as reference |
| Cascade staleness | MEDIUM | Run full health check across all topics; selectively recompile flagged pages; regenerate all indexes |
| Token cost explosion | LOW (financially MEDIUM) | Implement incremental compilation; retroactive savings start immediately; no content recovery needed |
| Prompt template breakage | MEDIUM | Revert to previous template version (git); recompile test topics to verify; roll out fix gradually |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Hallucinated wikilinks | Phase 1 (compile pipeline) | Every compilation run reports: X links generated, Y resolved, Z unresolved. Z must be 0. |
| Context window overload | Phase 1 (architecture), Phase 2 (implementation) | Compilation of a 50+ source topic completes without truncation or API errors |
| Compilation non-determinism | Phase 1 (prompt templates) | Recompiling the same topic twice produces identical section structure and wikilinks (prose may vary) |
| Frontmatter schema drift | Phase 1 (schema definition + validation) | Automated validator runs on every compilation; schema violations block the write |
| Incremental cascade failures | Phase 2-3 (incremental compilation) | After adding a new source, dependency graph correctly identifies all affected pages |
| Token cost explosion | Phase 1 (logging), Phase 2 (incremental) | Per-operation token costs are logged; incremental compilation reduces cost by 60%+ vs. full |
| Prompt template fragility | Phase 1 (template design + test suite) | "Golden test" topics produce acceptable output after any template change |

## Sources

- [The LLM context problem in 2026 (LogRocket)](https://blog.logrocket.com/llm-context-problem/) -- Context poisoning, distraction, confusion, and clash patterns
- [Context Window Limits: Why Your LLM Still Hallucinates](https://pr-peri.github.io/llm/2026/02/13/why-hallucination-happens.html) -- Lost in the Middle effect, retrieval precision
- [Karpathy's LLM Knowledge Bases: The Post-Code AI Workflow](https://antigravity.codes/blog/karpathy-llm-knowledge-bases) -- Trust, traceability, health check requirements
- [Non-Determinism of "Deterministic" LLM Settings (arXiv)](https://arxiv.org/html/2408.04667v5) -- Temperature=0 still non-deterministic
- [LLM Cost Optimization in 2026 (Mavik Labs)](https://www.maviklabs.com/blog/llm-cost-optimization-2026) -- Prompt caching, model routing, batch processing
- [Obsidian CLI announcement](https://dev.to/shimo4228/obsidians-official-cli-is-here-no-more-hacking-your-vault-from-the-back-door-3123) -- File operations, wikilink preservation, frontmatter management
- [Wikilinks in YAML frontmatter (Obsidian Forum)](https://forum.obsidian.md/t/wikilinks-in-yaml-front-matter/10052) -- Quoting requirements for Obsidian 1.4+
- [CRLF frontmatter issue](https://github.com/github/copilot-cli/issues/694) -- Line ending sensitivity in YAML frontmatter
- [7 Prompt Engineering Tricks to Mitigate Hallucinations](https://machinelearningmastery.com/7-prompt-engineering-tricks-to-mitigate-hallucinations-in-llms/) -- Structural constraints, format control
- [Karpathy LLM Knowledge Bases (VentureBeat)](https://venturebeat.com/data/karpathy-shares-llm-knowledge-base-architecture-that-bypasses-rag-with-an) -- Original architecture description
- [Token Optimization 2026 (Obvious Works)](https://www.obviousworks.ch/en/token-optimization-saves-up-to-80-percent-llm-costs/) -- 70-80% cost savings achievable with optimization

---
*Pitfalls research for: LLM-powered personal knowledge base with Obsidian compilation*
*Researched: 2026-04-04*
