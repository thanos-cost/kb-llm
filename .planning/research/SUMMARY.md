# Project Research Summary

**Project:** LLM Knowledge Base System
**Domain:** LLM-powered personal knowledge base / markdown compilation system
**Researched:** 2026-04-04
**Confidence:** HIGH

## Executive Summary

This project is a **markdown compilation toolkit** — conceptually a static site generator where the template engine is an LLM (Claude Code). Raw markdown sources are the input; structured, interlinked wiki pages are the build artifacts. The system implements Andrej Karpathy's compression pyramid architecture: raw sources at 100% verbosity, compiled wiki pages at 10-15%, and index files at 1%. This three-layer structure eliminates the need for vector databases or RAG pipelines entirely — structured text with explicit wikilinks replaces embedding-based retrieval. The recommended implementation is a lightweight Node.js CLI toolkit (4 production dependencies) that orchestrates the compilation pipeline while Claude Code acts as the LLM engine.

The recommended approach is to build a six-stage pipeline: Diff Engine (detect what changed) → Reader & Planner (read sources, plan operations) → Compiler (LLM transforms raw content to wiki pages) → Link Resolver (validate all wikilinks deterministically) → Index Generator (write files, rebuild indexes) → Validator & State Updater (verify output, record hashes). This sequencing matters because each stage minimizes cost for the next: the Diff Engine ensures the LLM only processes changed files, the Link Resolver corrects the LLM's hallucinated links, and the Validator catches schema drift before it compounds. The compile state is stored in a single `.compile-state.json` manifest using SHA-256 content hashes — never timestamps, which are unreliable.

The two highest risks are hallucinated wikilinks (the LLM confidently generates links to pages that do not exist, silently corrupting the knowledge graph) and token cost explosion from naive recompilation (a topic with 150+ sources can cost $10-20 per full recompile). Both risks have clear mitigations: a deterministic link resolver as a mandatory post-compilation pass, and hash-based incremental compilation as a first-class feature rather than an optimization. Frontmatter schema drift is the third critical risk — it must be locked down with Zod validation from day one, before any wiki pages are written.

## Key Findings

### Recommended Stack

The stack is intentionally minimal: Node.js 22 LTS (already installed at v22.20.0, has native `fs.glob` and `crypto`), TypeScript 5.7 with `tsx` for zero-config execution, and just four production dependencies. The philosophy is that Node.js built-ins handle file I/O, globbing, hashing, and path resolution — external packages only fill genuine gaps. The key decisions to lock in: gray-matter for frontmatter (the industry standard, used by Astro/Gatsby/VitePress), Zod for schema validation (TypeScript-native, one schema gives both runtime validation and compile-time types), and a custom 50-100 line regex module for wikilink extraction — not remark/unified, which is a full AST pipeline for a problem that is fundamentally string matching.

**Core technologies:**
- **Node.js 22 LTS**: Runtime — already installed, provides native `fs.glob`, `crypto`, `fs/promises`
- **TypeScript 5.7 + tsx ^4.21**: Type safety + zero-config execution — `tsx` is 2x faster than ts-node, no config gymnastics
- **gray-matter ^4.0.3**: Frontmatter parsing — the battle-tested standard across the JS ecosystem
- **Zod ^4.3**: Schema validation — TypeScript-first, automatic type inference from schema definitions
- **commander ^14.0**: CLI framework — zero deps, right weight class for 4-5 subcommands
- **Custom regex module**: Wikilink extraction — handles all Obsidian syntax forms in ~50-100 lines, no remark dependency
- **Vitest ^4.1**: Testing — native TypeScript support, fast, Jest-compatible API
- **picocolors ^1.1**: Terminal output — 14x smaller than chalk, basic colors only

**Explicitly excluded:** databases (vault IS the database), vector search (compression pyramid replaces RAG), file watchers (user-triggered batch only), markdown renderers (Obsidian renders natively), LLM SDK (Claude Code calls the toolkit, not vice versa).

### Expected Features

**Must have (table stakes):**
- **Raw source ingestion** — sources go into topic folders; agent never touches them (sacred boundary)
- **LLM compilation to structured wiki** — the core innovation; raw sources in, interlinked encyclopedia articles out
- **Wikilink interlinking** — every concept and cross-reference uses `[[wikilink]]` syntax; without this the output is dead text and Obsidian's graph view is useless
- **Frontmatter metadata** — source provenance, compilation dates, concept tags on every agent-written file
- **Index files (master + per-topic)** — the LLM's table of contents; enables efficient querying without re-reading everything
- **Topic-based organization** — self-contained topic folders with their own raw sources, wiki pages, and index
- **Querying against the knowledge base** — layered flow: index first, then wiki pages, then raw drill-down
- **Incremental compilation** — hash-based change detection; only recompile what changed; essential for cost management
- **Source provenance / traceability** — every wiki claim traceable back to its raw source

**Should have (competitive differentiators):**
- **Dual wiki views (reference + learning)** — same sources, different compilation prompts; reference view is LLM-optimized, learning view is human-readable narrative
- **Health checks / knowledge auditing** — scan for contradictions, gaps, staleness, missing cross-references
- **Report export (persistent Q&A)** — file query results back into the wiki so exploration compounds the knowledge base
- **Prompt template architecture** — configurable, version-controlled templates for each operation type
- **README.md as skill file** — teaches any LLM agent how to operate the knowledge base

**Defer (v2+):**
- Sub-topic splitting — only needed at 150+ sources per topic; build when you hit the limit
- Marp slide generation — presentation layer, architectural changes not required to add later
- Dataview/Bases integration — enhancement layer, not core
- Fine-tuning pipeline — requires significant scale to justify

### Architecture Approach

The system follows the **compiler pattern**: treat raw sources as source code, wiki pages as build artifacts, indexes as manifests, and `.compile-state.json` as a lockfile. This analogy directly informs every decision — incremental builds, prompt-as-config invalidation (prompt change forces recompile just as compiler flag change forces rebuild), immutable inputs, and reproducible outputs. The six-stage pipeline executes sequentially during a compile, with clear separation between expensive (LLM) operations in stages 2-3 and cheap (deterministic) operations in stages 1, 4, 5, and 6. Three interfaces interact with the shared file system: Claude Code (engine — reads raw, writes wiki/index), Obsidian (browser — reads everything, user edits only raw), and Claude Cowork (reading room — reads wiki/index, writes reports).

**Major components:**
1. **Diff Engine** — computes changeset of new/modified/deleted source files using SHA-256 hashes vs. `.compile-state.json`
2. **Reader & Planner** — reads changed sources and existing wiki frontmatter; produces ordered compilation plan (create/update/delete/skip per wiki page)
3. **Compiler (LLM Core)** — sends source content + prompt to LLM; receives raw wiki pages with unresolved wikilinks; the only component that calls the LLM
4. **Link Resolver** — validates every `[[wikilink]]` against actual file inventory using Obsidian resolution rules; deterministic correction of LLM hallucinated links
5. **Index Generator** — writes finalized wiki pages to disk; fully regenerates topic index and master index (never patches incrementally — indexes are cheap, stale indexes are dangerous)
6. **Validator & State Updater** — checks links, frontmatter, orphans; updates `.compile-state.json` with new hashes and contribution maps

**Key patterns:**
- Immutable input (raw sources never modified by agent — generated output is always fully reproducible from sources)
- Content-addressed caching (hashes, not timestamps — timestamps lie)
- Prompt-as-config invalidation (prompt change forces recompile of all pages compiled with that prompt)
- Separation of expensive (LLM) vs. cheap (deterministic) operations (only stages 2-3 require LLM calls)

### Critical Pitfalls

1. **Hallucinated wikilinks** — LLMs confidently generate links to nonexistent pages, silently corrupting the knowledge graph and building false topology over time. Prevention: pass existing page list into every compilation prompt; run a mandatory deterministic Link Resolver before writing any file to disk. Must be solved in Phase 1 before any wiki pages are written.

2. **Frontmatter schema drift** — LLMs vary field names and formats across runs (`compiled_date` vs. `date_compiled`, inconsistent tag formats). Prevention: define the schema in Zod before writing a single wiki page; validate every generated file before writing; never allow old and new formats to coexist.

3. **Token cost explosion** — full recompilation of 150+ sources costs $10-20+ per run; output tokens cost 4-8x more than input tokens. Prevention: hash-based incremental compilation as a first-class feature from Phase 1; log token usage per operation from day one; use Anthropic prompt caching (~10% of standard input cost) for static prompt prefixes.

4. **Context window overload** — stuffing 50+ sources into one prompt causes "Lost in the Middle" degradation where middle-positioned sources are ignored. Prevention: chunk compilation at 5-10 sources per pass; design the Reader & Planner to batch by concept cluster; set explicit thresholds (small: <50 direct compile, medium: 50-150 chunked, large: 150+ sub-topic split first).

5. **Compilation non-determinism** — same prompt on same sources produces different output each run, breaking incremental logic. Prevention: enforce structural anchors in prompts (exact section headings, frontmatter format, section order); never recompile unless source hash changed; accept prose variance as normal, check structural consistency.

## Implications for Roadmap

Based on combined research, the architecture, features, and pitfalls research all converge on the same phase structure. The critical path from FEATURES.md is: `Topic org → Source ingestion → Compilation → Wikilinks + Frontmatter + Indexes → Querying → Health checks + Dual views`. The build order from ARCHITECTURE.md maps directly onto this.

### Phase 1: Foundation and Scaffolding

**Rationale:** Everything downstream depends on folder conventions, frontmatter schema, and compile state format. Defining these upfront prevents schema drift (Pitfall 4) and creates the contract all later components implement. Architecture research identifies this as a prerequisite to all other work — changing these after pages accumulate requires migrating every generated file.

**Delivers:** Vault folder structure (`raw/`, `wiki/`, `index/`, `prompts/`, `reports/`), README.md skill file, frontmatter Zod schema definition, `.compile-state.json` format spec, CLI project initialization (`kb-tools/` with commander setup), prompt template scaffolding (empty templates with structure defined).

**Addresses:** Topic-based organization, frontmatter metadata standards, prompt template architecture, README.md skill file (from FEATURES.md table stakes + differentiators).

**Avoids:** Frontmatter schema drift (Pitfall 4), hardcoded file paths (technical debt pattern), LLM-generated filenames (naming inconsistency).

**Research flag:** Standard patterns — no additional research needed. Folder structure and schema design are well-understood decisions.

### Phase 2: Core Compilation Pipeline (MVP)

**Rationale:** Features research identifies compilation as the critical path all other features depend on. Architecture research specifies build order: basic Diff Engine first, then Compiler (LLM transformation), then Index Generator (write + index), then basic State Updater. Link validation must be part of this phase — Pitfall 1 (hallucinated wikilinks) must be solved before any wiki pages are written, not added as an afterthought.

**Delivers:** End-to-end compilation of a topic: raw sources in, wiki pages with frontmatter + validated wikilinks out, per-topic and master index updated, state file written. This is the moment the system becomes demonstrably useful.

**Addresses:** LLM compilation, wikilink interlinking, frontmatter metadata, index files, source provenance, single-view (reference) compilation (from FEATURES.md table stakes).

**Avoids:** Wikilink hallucination (Pitfall 1 — mandatory Link Resolver as pipeline stage), monolithic compilation anti-pattern (basic diff included), LLM writing to disk without validation pass (Validator runs before final write).

**Uses:** gray-matter (frontmatter), custom regex (wikilink extraction), Zod (schema validation), Node.js `fs.glob` + `crypto` (file scanning + hashing), commander (CLI entry points `kb compile`, `kb status`).

**Research flag:** Prompt template design likely needs `/gsd:research-phase`. The compilation prompt structure is the most empirically sensitive decision — structural anchors, frontmatter examples, link instructions, section ordering. Get this right before writing the first template.

### Phase 3: Incremental Compilation and Cost Controls

**Rationale:** Full recompilation is acceptable for MVP but becomes prohibitively expensive at any real scale (Pitfall 6: $10-20 per full rebuild at 150+ sources). This phase implements the full hash-based incremental system and the Reader & Planner as an explicit pipeline stage (needed for intelligent batching to address Pitfall 2: context window overload).

**Delivers:** Full Diff Engine with dependency tracking (which wiki pages each source contributed to), compilation plan generation (explicit create/update/delete/skip operations), prompt invalidation (recompile when prompt changes), token usage logging per operation, chunked compilation strategy for large topics, cascade detection (recheck pages linking to a recompiled page).

**Addresses:** Incremental compilation (from FEATURES.md table stakes); also unlocks reliable querying since query answers depend on the wiki being up-to-date.

**Avoids:** Token cost explosion (Pitfall 6), context window overload (Pitfall 2), cascade staleness via dependency manifest (Pitfall 5).

**Implements:** Diff Engine (Component 1) and Reader & Planner (Component 2) as fully independent pipeline stages with explicit interfaces.

**Research flag:** Standard patterns — incremental build architecture is well-documented in Gradle docs and build system literature. Prompt caching API reference is in Anthropic docs.

### Phase 4: Operational Features

**Rationale:** Querying and health checks both depend on the wiki existing and being reliable (produced by Phases 2-3). These are the operational features that make the knowledge base useful day-to-day. Report export is the lowest complexity differentiator (saves Q&A as markdown files) and immediately compounds knowledge base value.

**Delivers:** Layered query flow (master index → topic index → wiki pages → raw drill-down → "not found" fallback), query report export (save Q&A results to `reports/` as persistent markdown), full Validator & State Updater (link validation, frontmatter validation, orphan detection, zombie page cleanup from deleted sources).

**Addresses:** Querying (from FEATURES.md table stakes), report export (from differentiators), validation robustness (Validator as full Component 6).

**Avoids:** Silent query hallucination (explicit "not found" rather than hallucinating), orphaned wiki pages from deleted sources (zombie page detection in Validator).

**Research flag:** Standard patterns — query flow follows directly from the architecture diagram. No novel decisions. No research needed.

### Phase 5: Health Checks and Dual Views

**Rationale:** Health checks (audit for gaps, contradictions, staleness) and the learning view (second compilation prompt) are independent from the core pipeline once Phases 2-3 are stable. They deliver the strongest differentiators — no competitor offers automated knowledge auditing or dual compilation views. Learning view is the same pipeline with a different prompt once the pipeline is proven reliable.

**Delivers:** Health check operation (LLM scans wiki for contradictions, gaps, stale content, missing connections; writes report to `reports/`), learning view compilation (narrative, human-optimized output from the same raw sources using `prompts/compile-learning.md`), view-specific index entries, cross-view linking.

**Addresses:** Health checks, dual wiki views, prompt template architecture extension (from FEATURES.md differentiators).

**Avoids:** Prompt template fragility (Pitfall 7) — by this phase the "golden test" topics from Phase 2 cover both compilation prompts; the learning view prompt is added to the same test harness before deployment.

**Research flag:** Health check prompting likely needs `/gsd:research-phase`. Contradiction detection and gap analysis require specific prompting strategies that are worth researching before implementation — health checks consume significant tokens and produce misleading results if the prompt is wrong.

### Phase Ordering Rationale

- Foundation before pipeline because folder conventions and schema are the contract everything else implements.
- Core pipeline before incremental because you cannot optimize something that does not exist — MVP full-recompile is acceptable.
- Incremental before operational because query reliability depends on the wiki being current; a stale wiki produces misleading answers.
- Operational before dual views because health checks validate compilation quality, which should be verified for the reference view before adding a second view with a second prompt.
- This ordering directly mirrors the dependency graph from FEATURES.md: `Topic org → Ingestion → Compilation → Wikilinks + Frontmatter + Indexes → Querying → Health checks + Dual views`.

### Research Flags

Phases likely needing `/gsd:research-phase` during planning:
- **Phase 2 (prompt template design):** Compilation prompt structure is the most empirically sensitive decision. Structural anchors, frontmatter examples, link instructions, and section ordering all affect output quality significantly. Research before writing the first template.
- **Phase 5 (health check prompting):** Contradiction detection and gap analysis require specific prompting strategies with documented approaches. Research before implementation.

Phases with standard patterns (skip research-phase):
- **Phase 1:** Folder structure, Zod schemas, and CLI scaffolding follow established patterns. No research needed.
- **Phase 3:** Incremental build architecture is thoroughly documented. Prompt caching is in Anthropic's API docs.
- **Phase 4:** Query flow follows directly from the architecture diagram. No novel decisions.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All technologies are battle-tested with official documentation. Node.js 22 confirmed installed at v22.20.0. Version numbers verified against current npm releases. Every alternative considered and rejected with clear rationale. |
| Features | HIGH | Feature set based directly on Karpathy's published architecture plus competitive analysis of NotebookLM, Mem, Reflect, Notion AI. Feature dependencies mapped explicitly. MVP scope is well-reasoned. |
| Architecture | HIGH | Compiler pattern is a well-established analogy with direct implementation precedents (static site generators, Gradle incremental builds). Six-component pipeline is internally consistent with clear interfaces between components. |
| Pitfalls | HIGH | Pitfalls sourced from empirical research — non-determinism paper (arXiv), cost optimization studies (Mavik Labs), Obsidian-specific gotchas with version-specific citations. Recovery strategies documented for each pitfall. |

**Overall confidence:** HIGH

### Gaps to Address

- **Prompt template design:** The compilation prompt structure is the most important and least certain decision. Research identified the problem (structural anchors, format consistency, example frontmatter in prompt) but the specific prompt that produces high-quality wiki output requires empirical testing. Address in Phase 2 planning with a dedicated `/gsd:research-phase` pass.
- **Chunking strategy at scale:** At 50+ sources, the chunking batch size (5-10 sources per pass) is a rough guideline. The optimal size depends on average source length and compilation prompt verbosity. Validate with actual topic sizes during Phase 3 implementation.
- **Obsidian wikilink resolution edge cases:** Cross-topic links and case sensitivity behavior (macOS case-insensitive vs. Linux case-sensitive filesystems) need validation against the actual Obsidian version in use. Address during Phase 2 Link Resolver implementation.
- **Vault path configuration:** Where the Obsidian vault lives on disk and how the CLI is configured to find it needs design during Phase 1. The kb-tools/ directory lives outside the vault — the path relationship must be explicit in config, not hardcoded.

## Sources

### Primary (HIGH confidence)
- [Karpathy LLM Knowledge Bases (VentureBeat)](https://venturebeat.com/data/karpathy-shares-llm-knowledge-base-architecture-that-bypasses-rag-with-an) — compression pyramid, compilation philosophy, health check architecture
- [Karpathy method deep-dive (AntiGravity Codes)](https://antigravity.codes/blog/karpathy-llm-knowledge-bases) — implementation details, dual views, report export
- [Karpathy original post (DeepakNess)](https://deepakness.com/raw/llm-knowledge-bases/) — original architecture description
- [gray-matter on npm](https://www.npmjs.com/package/gray-matter) — frontmatter library, v4.0.3 confirmed
- [commander on npm](https://www.npmjs.com/package/commander) — CLI framework, v14.0.3 confirmed
- [Zod v4 release notes](https://zod.dev/v4) — schema validation, v4.3.6 confirmed
- [tsx on npm](https://www.npmjs.com/package/tsx) — TS runner, v4.21.0 confirmed
- [Vitest](https://vitest.dev/) — test framework, v4.1.2 confirmed
- [Node.js 22 fs.glob documentation](https://nodejs.org/api/fs.html) — native glob confirmed stable in Node 22.17.0
- [Non-Determinism of "Deterministic" LLM Settings (arXiv)](https://arxiv.org/html/2408.04667v5) — temperature=0 non-determinism verified
- [LLM Cost Optimization in 2026 (Mavik Labs)](https://www.maviklabs.com/blog/llm-cost-optimization-2026) — prompt caching, model routing strategies
- [Obsidian CLI announcement](https://dev.to/shimo4228/obsidians-official-cli-is-here-no-more-hacking-your-vault-from-the-back-door-3123) — file operations, wikilink preservation

### Secondary (MEDIUM confidence)
- [Obsidian wikilink regex patterns](https://joschua.io/posts/2023/06/01/regex-for-obsidian-links/) — wikilink extraction regex patterns
- [Context Window Limits: Why Your LLM Still Hallucinates](https://pr-peri.github.io/llm/2026/02/13/why-hallucination-happens.html) — Lost in the Middle effect documented
- [Incremental build architecture (Gradle docs)](https://docs.gradle.org/current/userguide/incremental_build.html) — build system patterns applied to compile pipeline design
- [tsx vs ts-node comparison (LogRocket)](https://blog.logrocket.com/running-typescript-node-js-tsx-vs-ts-node-vs-native/) — TS runner selection rationale
- [KnowledgeBase Guardian](https://github.com/datarootsio/knowledgebase_guardian) — contradiction detection in knowledge bases
- [Obsidian Skills by Steph Ango](https://github.com/kepano/obsidian-skills) — official agent skills for Obsidian

### Tertiary (contextual)
- [Obsidian wikilinks in YAML frontmatter (Forum)](https://forum.obsidian.md/t/wikilinks-in-yaml-front-matter/10052) — quoting requirement for Obsidian 1.4+; needs validation against installed version
- [DAIR.AI analysis of LLM Knowledge Bases](https://academy.dair.ai/blog/llm-knowledge-bases-karpathy) — implementation context and technical analysis
- [picocolors on GitHub](https://github.com/alexeyraspopov/picocolors) — 14x smaller than chalk benchmark

---
*Research completed: 2026-04-04*
*Ready for roadmap: yes*
