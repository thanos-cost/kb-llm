---
phase: 04-operational-features
plan: 02
subsystem: health-check
tags: [lint, staleness, orphan-detection, link-graph, sha256, llm-analysis]

# Dependency graph
requires:
  - phase: 04-operational-features/01
    provides: "Query pipeline, LogEntry extended with 'lint' operation type"
  - phase: 02-compilation
    provides: "Compile state with source hashes, link-validator extractWikilinks, state.ts readState"
provides:
  - "lintTopic() pipeline with deterministic + LLM hybrid analysis"
  - "Staleness detection via SHA-256 hash comparison against compile state"
  - "Orphan page detection via link graph traversal"
  - "LLM-powered gap/contradiction/suggestion/schema-review analysis"
  - "Lint report saved to reports/{topic}-lint.md"
  - "kb lint <topic> CLI command with --prompt/--model/--json flags"
affects: [04-operational-features/03]

# Tech tracking
tech-stack:
  added: []
  patterns: ["Deterministic + LLM hybrid pipeline (compute what you can, delegate semantic analysis to LLM)"]

key-files:
  created:
    - kb-tools/src/lib/linter.ts
    - kb-tools/src/prompts/lint.md
    - kb-tools/src/commands/lint.ts
    - kb-tools/tests/lint.test.ts
  modified:
    - kb-tools/src/cli.ts

key-decisions:
  - "Deterministic findings passed to LLM as context so it skips redundant checks"
  - "Orphan detection scans ALL wiki pages (including connections/_-prefixed) for outbound links but only flags concept pages as orphans"
  - "Topic index also scanned for inbound links during orphan detection"
  - "Report saved to reports/ directory (not inside raw/ or notes/) so safeWrite is safe to use"

patterns-established:
  - "Hybrid pipeline: deterministic checks first, LLM for semantic analysis, combined report"

requirements-completed: [HLTH-01, HLTH-02, HLTH-03, HLTH-04, HLTH-05]

# Metrics
duration: 4min
completed: 2026-04-08
---

# Phase 4 Plan 2: Lint Pipeline Summary

**kb lint command with hybrid deterministic staleness/orphan detection (SHA-256 + link graph) and LLM-powered gap/contradiction/suggestion/schema analysis, reports saved to reports/{topic}-lint.md**

## Performance

- **Duration:** 4 min
- **Started:** 2026-04-08T21:11:15Z
- **Completed:** 2026-04-08T21:15:08Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Staleness detection compares current file hashes against compile state using SHA-256, traces through contributed_to to identify affected wiki pages
- Orphan detection builds link graph from all wiki pages and topic index, finds concept pages with zero inbound links (excluding connections and _-prefixed files)
- LLM performs semantic analysis: gap detection, contradiction finding, suggestions, schema review
- Full lint report combines all sections into structured markdown saved to reports/{topic}-lint.md
- 7 integration tests covering all deterministic paths and edge cases

## Task Commits

Each task was committed atomically:

1. **Task 1: Create lint prompt + linter.ts pipeline + tests** (TDD)
   - `012191a` (test: add failing tests for lint pipeline)
   - `8539e88` (feat: implement lint pipeline with deterministic + LLM hybrid analysis)
2. **Task 2: Create lint CLI command and register in cli.ts** - `587284a` (feat)

## Files Created/Modified
- `kb-tools/src/lib/linter.ts` - Core lint pipeline: 14-stage hybrid deterministic + LLM analysis
- `kb-tools/src/prompts/lint.md` - Lint prompt template with Gap Analysis, Contradictions, Suggestions, Schema Review
- `kb-tools/src/commands/lint.ts` - CLI command handler with --prompt/--model/--json flags
- `kb-tools/tests/lint.test.ts` - 7 integration tests for staleness, orphans, report structure, file output, log
- `kb-tools/src/cli.ts` - Added lint command registration

## Decisions Made
- Deterministic findings (staleness, orphans) are computed first and passed to the LLM as context, so the LLM focuses on semantic analysis only
- Orphan detection scans ALL wiki pages (including connections and _-prefixed files) for outbound links, but only concept pages are flagged as orphans -- this matches the convention that connections and _topic_index are structural, not content pages
- Topic index file is also scanned for inbound links, so pages referenced from the index are not false-positive orphans
- Reports directory is at the kb root level (reports/), separate from raw/ and notes/, so safeWrite boundary checks are satisfied

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Lint pipeline complete, ready for Plan 03 (dual-view/report features)
- All 132 tests pass across 15 test files
- TypeScript compiles clean

---
*Phase: 04-operational-features*
*Completed: 2026-04-08*
