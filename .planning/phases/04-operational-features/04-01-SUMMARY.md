---
phase: 04-operational-features
plan: 01
subsystem: query
tags: [llm, query, compression-pyramid, cli, write-file-atomic]

# Dependency graph
requires:
  - phase: 02-compilation-pipeline
    provides: "compiler.ts (readTopicNotes, scanDirectory), llm.ts (callClaudeRaw), prompt-loader.ts, token-counter.ts"
  - phase: 03-incremental-ingestion
    provides: "activity-log.ts (appendLogEntry), ingester.ts pipeline pattern"
provides:
  - "queryTopic() pipeline for querying knowledge base topics"
  - "fileQueryResult() for filing query answers back to raw/{topic}/reports/"
  - "query.md prompt template with compression pyramid navigation"
  - "kb query CLI command with --save, --prompt, --model, --json flags"
  - "Extended LogEntry type with query and lint operations"
affects: [04-02, 04-03]

# Tech tracking
tech-stack:
  added: [write-file-atomic (direct usage bypassing safeWrite for raw/ writes)]
  patterns: [compression-pyramid-query, layered-context-assembly, budget-gated-raw-inclusion]

key-files:
  created:
    - kb-tools/src/lib/querier.ts
    - kb-tools/src/prompts/query.md
    - kb-tools/src/commands/query.ts
    - kb-tools/tests/query.test.ts
  modified:
    - kb-tools/src/lib/activity-log.ts
    - kb-tools/src/cli.ts

key-decisions:
  - "RAW_TOKEN_BUDGET set to 150K -- raw source content included only when index+wiki+notes fits with 10K headroom"
  - "fileQueryResult uses writeFileAtomic directly, not safeWrite -- safeWrite blocks raw/ writes but reports belong there"
  - "Query pipeline reads wiki pages but skips connections.md and _-prefixed files (same convention as ingester)"
  - "LogEntry extended with both query and lint operations proactively -- lint needed for plan 04-02"

patterns-established:
  - "Query pipeline: layered context assembly (index -> wiki -> notes -> raw with budget check)"
  - "Budget-gated inclusion: raw sources included as content when under budget, paths-only when over"
  - "Report filing: query answers written to raw/{topic}/reports/ with source: query frontmatter marker"

requirements-completed: [QURY-01, QURY-02, QURY-03, QURY-04]

# Metrics
duration: 3min
completed: 2026-04-08
---

# Phase 4 Plan 1: Query Pipeline Summary

**Query pipeline with compression pyramid navigation (index -> wiki -> raw), Sources Consulted citations, and --save to file answers back into raw/{topic}/reports/**

## Performance

- **Duration:** 3 min
- **Started:** 2026-04-08T21:04:23Z
- **Completed:** 2026-04-08T21:08:14Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- queryTopic() pipeline reads layered context (index -> wiki -> notes -> raw with budget gate) and returns LLM-synthesized answer
- Query answers include Sources Consulted section with [[wikilink]] references to wiki pages and raw sources
- fileQueryResult() writes answers to raw/{topic}/reports/ with source: query frontmatter marker (bypasses safeWrite raw boundary)
- LogEntry extended with 'query' and 'lint' operations plus optional question field
- kb query <topic> "<question>" CLI command with --save, --prompt, --model, --json flags
- 6 new tests (125 total), all passing

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend LogEntry, create query prompt, build querier.ts** - `95cfa24` (test: RED), `bfa15f2` (feat: GREEN)
2. **Task 2: Create query CLI command and register in cli.ts** - `b6e908d` (feat)

**Plan metadata:** (pending)

_Note: Task 1 followed TDD with RED/GREEN commits_

## Files Created/Modified
- `kb-tools/src/lib/querier.ts` - Query pipeline orchestrator (queryTopic, fileQueryResult)
- `kb-tools/src/prompts/query.md` - Query prompt template with compression pyramid instructions
- `kb-tools/src/commands/query.ts` - CLI command handler for kb query
- `kb-tools/tests/query.test.ts` - 6 integration tests for query pipeline
- `kb-tools/src/lib/activity-log.ts` - Extended LogEntry with query/lint operations and question field
- `kb-tools/src/cli.ts` - Registered query command with arguments and flags

## Decisions Made
- RAW_TOKEN_BUDGET set to 150K tokens -- includes raw source content only when combined index+wiki+notes is under 140K, keeping total within Claude's context window
- fileQueryResult writes directly with writeFileAtomic instead of safeWrite -- safeWrite correctly blocks raw/ writes but filed query reports intentionally go there
- Query pipeline skips connections.md and underscore-prefixed files when reading wiki pages (same convention as ingester, these are regenerated artifacts)
- Extended LogEntry proactively with both 'query' and 'lint' since lint is needed for plan 04-02

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Query pipeline complete, ready for plan 04-02 (lint/health) and 04-03 (dual views/reports)
- LogEntry already includes 'lint' operation for plan 04-02

---
*Phase: 04-operational-features*
*Completed: 2026-04-08*
