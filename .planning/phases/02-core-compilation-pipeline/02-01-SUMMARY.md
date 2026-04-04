---
phase: 02-core-compilation-pipeline
plan: 01
subsystem: compilation
tags: [zod, wikilinks, tokenizer, markdown, gray-matter, vitest]

# Dependency graph
requires:
  - phase: 01-foundation-and-safety
    provides: "Zod schemas (FrontmatterSchema, CompileStateSchema), vault.ts (resolveKbRoot, KB_DIRS), safety.ts, config.ts"
provides:
  - "CompileOutputSchema and CompilePageSchema for LLM JSON output validation"
  - "extractWikilinks and validateLinks for link integrity checking"
  - "generateMasterIndex for deterministic topic index rendering"
  - "estimateTokens, checkContextLimits, formatTokenSummary for context budget tracking"
  - "loadPrompt for reading compilation prompt templates from disk"
affects: [02-02-compiler-orchestrator, 02-03-link-integrity, 04-operational-features]

# Tech tracking
tech-stack:
  added: []
  patterns: [pure-function-modules, word-based-token-heuristic, wikilink-regex-extraction]

key-files:
  created:
    - kb-tools/src/lib/link-validator.ts
    - kb-tools/src/lib/index-generator.ts
    - kb-tools/src/lib/token-counter.ts
    - kb-tools/src/lib/prompt-loader.ts
    - kb-tools/tests/link-validator.test.ts
    - kb-tools/tests/index-generator.test.ts
    - kb-tools/tests/token-counter.test.ts
    - kb-tools/tests/prompt-loader.test.ts
  modified:
    - kb-tools/src/types/index.ts

key-decisions:
  - "Token estimation uses 1.3 words-per-token heuristic -- fast, no dependencies, slightly overestimates (safe direction)"
  - "Link validator normalizes .md extension for comparison -- handles both with/without .md in file sets"
  - "Index generator uses gray-matter stringify for YAML frontmatter -- consistent with frontmatter.ts pattern"

patterns-established:
  - "Pure function modules: no I/O side effects except prompt-loader (filesystem read only)"
  - "Wikilink regex: /\\[\\[([^\\]]+?)\\]\\]/g with pipe/hash splitting for display text and heading anchors"

requirements-completed: [COMP-04, COMP-05, COMP-07, COMP-08, LINK-01, LINK-02, LINK-03, LINK-04]

# Metrics
duration: 4min
completed: 2026-04-04
---

# Phase 2 Plan 1: Compilation Utility Modules Summary

**Wikilink extraction/validation, master index generation, token counting, and prompt loading -- pure utility modules with full test coverage for the compilation pipeline**

## Performance

- **Duration:** 4 min
- **Started:** 2026-04-04T18:11:23Z
- **Completed:** 2026-04-04T18:15:17Z
- **Tasks:** 2
- **Files modified:** 9

## Accomplishments

- CompileOutputSchema and CompilePageSchema define the LLM JSON response contract for structured compilation output
- Link validator extracts all Obsidian wikilink forms ([[name]], [[path]], [[name|display]], [[name#heading]]) and validates against a known file set
- Index generator produces a deterministic alphabetically-sorted markdown table with YAML frontmatter from topic metadata
- Token counter provides approximate estimates (1.3x word count) with context limit warnings at 100K and 300K thresholds
- Prompt loader reads templates from kb/prompts/ by name with a clear error message when templates are missing

## Task Commits

Each task was committed atomically (TDD: RED then GREEN):

1. **Task 1: CompileOutput schema + link-validator + index-generator**
   - `e2c1b98` (test: failing tests for link-validator and index-generator)
   - `d66a10c` (feat: implement CompileOutput schema, link-validator, and index-generator)
2. **Task 2: token-counter + prompt-loader**
   - `866e414` (test: failing tests for token-counter and prompt-loader)
   - `4064239` (feat: implement token-counter and prompt-loader modules)

## Files Created/Modified

- `kb-tools/src/types/index.ts` - Added CompileOutputSchema, CompilePageSchema, CompileOutput, CompilePage types
- `kb-tools/src/lib/link-validator.ts` - extractWikilinks (regex-based), validateLinks (against file set), WikiLink and LinkValidationResult interfaces
- `kb-tools/src/lib/index-generator.ts` - generateMasterIndex (sorted markdown table with frontmatter), TopicSummary interface
- `kb-tools/src/lib/token-counter.ts` - estimateTokens (word heuristic), checkContextLimits (100K/300K thresholds), formatTokenSummary
- `kb-tools/src/lib/prompt-loader.ts` - loadPrompt (reads from kb/prompts/{name}.md with ENOENT handling)
- `kb-tools/tests/link-validator.test.ts` - 11 tests covering all wikilink forms and validation scenarios
- `kb-tools/tests/index-generator.test.ts` - 5 tests covering empty input, sorting, table format, frontmatter
- `kb-tools/tests/token-counter.test.ts` - 7 tests covering estimation, thresholds, formatting
- `kb-tools/tests/prompt-loader.test.ts` - 3 tests covering read, missing file error, error message content

## Decisions Made

- **Token estimation heuristic (1.3x):** Uses word count multiplied by 1.3 rather than a real tokenizer. This is a well-known approximation for modern tokenizers (GPT-4, Claude) that slightly overestimates -- the safe direction for context limit warnings. Avoids adding a heavy tokenizer dependency.
- **Link target normalization:** The validator strips `.md` extensions before checking the file set, so links like `[[concept.md]]` resolve correctly against sets storing paths without extensions.
- **Index frontmatter via gray-matter:** Uses `matter.stringify()` for YAML serialization, staying consistent with the frontmatter.ts module pattern from Phase 1.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All utility modules are ready for the compiler orchestrator (Plan 02) to import and compose
- Key exports available: `extractWikilinks`, `validateLinks`, `generateMasterIndex`, `estimateTokens`, `checkContextLimits`, `formatTokenSummary`, `loadPrompt`, `CompileOutputSchema`
- Full test suite passes (72 tests: 46 Phase 1 + 26 new)
- TypeScript compiles cleanly with no errors

## Self-Check: PASSED

- All 10 files verified on disk
- All 4 commits verified in git log

---
*Phase: 02-core-compilation-pipeline*
*Completed: 2026-04-04*
