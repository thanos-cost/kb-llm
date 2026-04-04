---
phase: 02-core-compilation-pipeline
plan: 02
subsystem: compiler
tags: [claude-cli, subprocess, json-schema, llm, wikilinks, atomic-writes, pipeline]

# Dependency graph
requires:
  - phase: 01-foundation-and-safety
    provides: safeWrite, safeDelete, frontmatter, state, vault, config modules
  - phase: 02-core-compilation-pipeline/plan-01
    provides: link-validator, index-generator, token-counter, prompt-loader, CompileOutputSchema
provides:
  - callClaude() subprocess wrapper for invoking claude -p with JSON schema
  - parseStructuredOutput() for validating LLM responses against Zod schemas
  - compileTopic() 12-stage pipeline orchestrator
  - compile-reference.md prompt template for reference wiki generation
affects: [02-03-compile-command, 03-init-command, 04-operational-features]

# Tech tracking
tech-stack:
  added: []
  patterns: [subprocess-wrapper, pipeline-orchestrator, atomic-rollback, bare-name-link-resolution]

key-files:
  created:
    - kb-tools/src/lib/llm.ts
    - kb-tools/src/lib/compiler.ts
    - kb-tools/src/prompts/compile-reference.md
    - kb-tools/tests/compile.test.ts
  modified: []

key-decisions:
  - "Bare wikilink names added to augmented file set for within-topic link resolution"
  - "LLM module uses spawn() with stdin pipe for large prompt delivery"
  - "JSON schema defined inline rather than via zod-to-json-schema converter"

patterns-established:
  - "Pipeline orchestrator: 12 sequential stages with early abort on failure"
  - "Atomic rollback: collect all writes, execute sequentially, rollback on any failure"
  - "LLM mock pattern: vi.mock with satisfies ClaudeResult for type-safe test mocks"

requirements-completed: [COMP-01, COMP-02, COMP-03, COMP-06]

# Metrics
duration: 5min
completed: 2026-04-04
---

# Phase 2 Plan 2: LLM Wrapper and Compiler Pipeline Summary

**claude -p subprocess wrapper with JSON schema support and 12-stage compilation pipeline orchestrator with atomic rollback, link validation, and master index regeneration**

## Performance

- **Duration:** 5 min
- **Started:** 2026-04-04T18:18:26Z
- **Completed:** 2026-04-04T18:24:06Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- LLM subprocess wrapper (callClaude) invokes claude -p with --output-format json and --json-schema for structured output
- Compiler orchestrator runs 12 pipeline stages: read sources, check context limits, load prompt, scan vault, build prompt, call LLM, validate links, retry broken links, write pages atomically, update state, regenerate master index, show token summary
- compile-reference.md prompt template provides comprehensive self-contained instructions for concept-based wiki generation
- Integration tests with mocked LLM prove all pipeline stages work end-to-end (7 tests covering page creation, frontmatter, indexes, state, rollback, connections)

## Task Commits

Each task was committed atomically:

1. **Task 1: Create LLM subprocess wrapper and compile-reference.md prompt template** - `ffa12c7` (feat)
2. **Task 2: Create compiler orchestrator with pipeline stages, atomic rollback, and integration tests** - `f0f11e6` (feat)

**Plan metadata:** (pending)

## Files Created/Modified
- `kb-tools/src/lib/llm.ts` - Claude CLI subprocess wrapper with callClaude() and parseStructuredOutput()
- `kb-tools/src/lib/compiler.ts` - 12-stage compilation pipeline orchestrator with atomic rollback
- `kb-tools/src/prompts/compile-reference.md` - Prompt template for reference wiki compilation
- `kb-tools/tests/compile.test.ts` - Integration tests with mocked LLM (7 tests)

## Decisions Made
- Bare wikilink names (e.g., "concept-beta") are added to the augmented file set alongside full paths (e.g., "wiki/topic/reference/concept-beta") for within-topic link resolution. This matches how Obsidian resolves bare [[name]] links by searching the vault.
- JSON schema for the LLM is defined as a literal object rather than using a zod-to-json-schema converter, keeping the dependency surface minimal.
- The prompt is piped via stdin rather than as a CLI argument, since compile prompts can be very large (tens of thousands of characters).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed bare-name wikilink resolution in link validation**
- **Found during:** Task 2 (compiler orchestrator)
- **Issue:** Within-topic links like [[concept-beta]] were reported as broken because the augmented file set only contained full paths (wiki/topic/reference/concept-beta), not bare names
- **Fix:** Added bare filenames to the augmented file set alongside full paths, matching Obsidian's resolution behavior
- **Files modified:** kb-tools/src/lib/compiler.ts
- **Verification:** All 7 compile tests pass without broken link warnings
- **Committed in:** f0f11e6 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Essential fix for correct link validation. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- LLM wrapper and compiler pipeline are complete and tested
- Ready for Plan 03: compile CLI command registration and init command updates
- All Plan 01 utility modules are imported and used by the compiler

## Self-Check: PASSED

All 4 created files verified on disk. Both commit hashes (ffa12c7, f0f11e6) found in git log.

---
*Phase: 02-core-compilation-pipeline*
*Completed: 2026-04-04*
