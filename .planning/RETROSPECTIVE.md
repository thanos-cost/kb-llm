# Retrospective

## Milestone: v1.0 — LLM Knowledge Base System

**Shipped:** 2026-04-08
**Phases:** 5 | **Plans:** 14 | **Timeline:** 5 days

### What Was Built

1. Vault scaffolding with Zod-validated frontmatter schema and path-traversal-proof raw/notes safety boundaries
2. Batch compilation pipeline — raw sources → structured wiki pages with wikilinks, indexes, and frontmatter
3. Personal notes integration — protected read-only context for LLM with programmatic index sections
4. 17-stage incremental ingestion with preservation-first prompting, change detection, and activity logging
5. Query pipeline with compression pyramid navigation (index→wiki→raw) and 150K token budget gate
6. Hybrid lint pipeline — deterministic staleness/orphan detection + LLM-powered semantic analysis

### What Worked

- **Coarse phase granularity** — 43 requirements compressed into 5 phases kept planning overhead minimal while maintaining traceability
- **Wave-based parallel execution** — independent plans within phases ran simultaneously, cutting execution time
- **Pattern reuse across phases** — CLI handler pattern, prompt template copy pattern, and `callClaudeRaw()` convention established in Phase 2 carried cleanly through Phases 3 and 4
- **TDD cycle** — RED tests before GREEN implementation caught interface mismatches early
- **Preservation-first prompting** — placing existing wiki content first in ingestion prompts prevented LLM from destroying prior work

### What Was Inefficient

- **ROADMAP.md plan checkbox drift** — `phase complete` CLI didn't always update plan-level checkboxes or progress table correctly; required manual Edit fixes after Phase 3 and Phase 4
- **Phase 2 verification left 3 manual tests** — Obsidian link resolution and live LLM quality couldn't be verified programmatically; still outstanding

### Patterns Established

- `callClaudeRaw()` over structured `callClaude()` — text-based `===FILE===` parsing replaced JSON schema approach in Phase 2 and became the standard
- Programmatic post-LLM section injection — deterministic notes sections appended after LLM output (never trusted LLM to include them)
- State merge (not replace) during ingestion — preserves existing source hashes
- `fs.access` idempotency guard for init-time file creation — never overwrites user customizations
- Boundary errors as distinct classes (`RawBoundaryError`, `NotesBoundaryError`) for targeted error handling

### Key Lessons

- **Prompt design is empirically sensitive** — the ingestion prompt went through multiple iterations before the preservation-first approach worked reliably
- **Safety boundaries pay for themselves** — `assertNotRaw` and `assertNotNotes` caught real bugs during development (not just theoretical protection)
- **Dead code accumulates fast** — `callClaude()` and `CompileOutputSchema` became dead in Phase 2 when the approach shifted; should clean up sooner
- **LLM-dependent requirements need enforcement strategy** — CITE-01, INGS-04, QURY-03 all rely on prompt compliance with no validation; future versions should add post-output checks

### Tech Debt Carried Forward

- Dead code: `callClaude()`, `parseStructuredOutput()`, `CompileOutputSchema` in llm.ts and types/index.ts
- CITE-01: No post-LLM citation enforcement
- `fileQueryResult` bypasses `safeWrite` to write to `raw/` — intentional but inconsistent
- Phase 2 has 3 unverified manual test items

---

## Cross-Milestone Trends

| Metric | v1.0 |
|--------|------|
| Phases | 5 |
| Plans | 14 |
| Timeline | 5 days |
| Source LOC | 4,229 |
| Test LOC | 2,756 |
| Tests | 138 |
| Requirements satisfied | 42/43 (98%) |
