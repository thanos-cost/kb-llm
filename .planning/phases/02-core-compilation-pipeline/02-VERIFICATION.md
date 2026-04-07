---
phase: 02-core-compilation-pipeline
verified: 2026-04-04T20:34:00Z
status: human_needed
score: 11/12 must-haves verified
re_verification: false
human_verification:
  - test: "Run `kb compile <topic>` against a real vault with raw sources and observe the full pipeline"
    expected: "Progress messages appear (Reading N raw sources... / Compiling... / Validating links... / Writing N wiki pages...), wiki pages are written with valid frontmatter and [[wikilinks]], topic and master indexes are generated, compile state is updated"
    why_human: "Integration tests mock the LLM subprocess. Real LLM output quality, wikilink resolution in Obsidian, and end-to-end pipeline correctness under live conditions cannot be verified programmatically."
  - test: "Open generated wiki pages in Obsidian and click wikilinks"
    expected: "[[concept-name]] bare links resolve to pages within the same topic. [[raw/topic/file]] links resolve to raw source files. Cross-topic links resolve if the target topic exists."
    why_human: "Obsidian link resolution depends on vault structure and Obsidian's internal resolver, which cannot be tested in CI."
  - test: "Run `kb validate` after compilation"
    expected: "All compiled pages pass Zod frontmatter validation (source: agent, view: reference, compiled date, raw_sources, concepts all valid)"
    why_human: "Validates actual written-to-disk output against schema in the live vault environment."
---

# Phase 2: Core Compilation Pipeline Verification Report

**Phase Goal:** Users can compile a topic's raw sources and get well-structured, interlinked wiki pages with validated wikilinks, correct frontmatter, and up-to-date indexes
**Verified:** 2026-04-04T20:34:00Z
**Status:** human_needed (all automated checks passed; live LLM and Obsidian verification pending)
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can run `kb compile <topic>` and the full compilation pipeline executes | VERIFIED | `kb-tools/src/commands/compile.ts` exports `compileCommand`, registered in `cli.ts` with `.command('compile').argument('<topic>')`. Calls `compileTopic()`. 7 integration tests pass with mocked LLM. |
| 2 | Wikilinks in compiled output are extracted and validated before writing | VERIFIED | `link-validator.ts` implements `extractWikilinks` (regex `/\[\[([^\]]+?)\]\]/g`) and `validateLinks` against existingFiles Set. Compiler Stages 7-8 extract from all content and retry if broken. 11 passing unit tests. |
| 3 | Every compiled wiki page has correct YAML frontmatter | VERIFIED | `compiler.ts` Stage 9 constructs `Frontmatter` object with `source: 'agent'`, `view: 'reference'`, `compiled: today`, `raw_sources`, `concepts` and passes to `stringifyFrontmatter()`. Integration test "compiled pages have valid frontmatter" asserts this passes Zod validation. |
| 4 | Per-topic index is written after every compile | VERIFIED | `compiler.ts` Stage 9 writes `index/{topic}-index.md` with frontmatter. Integration test "topic index is written to index/{topic}-index.md" passes. |
| 5 | Master index is regenerated after every compile | VERIFIED | `compiler.ts` Stage 11 scans all topic index files, builds `TopicSummary[]`, calls `generateMasterIndex()`, writes to `index/master-index.md` via `safeWrite()`. Integration test "master index is written to index/master-index.md" passes. |
| 6 | LLM is invoked via `claude -p` subprocess with JSON schema | VERIFIED | `llm.ts` spawns `claude` with args `['-p', '--output-format', 'json', '--json-schema', ...]`. Prompt piped via stdin. `callClaude()` and `parseStructuredOutput()` fully implemented. |
| 7 | On failure, no partial wiki pages remain on disk (atomic rollback) | VERIFIED | `compiler.ts` Stage 9 collects all write paths first, then writes sequentially, catching any error and calling `safeDelete()` on all previously written paths before re-throwing. |
| 8 | Compile state is updated after successful compilation | VERIFIED | Stage 10 reads state, builds SHA-256 hashes of each source, records `compiled_at`, `contributed_to`, `prompt_hash`, sets `last_compile`. Integration test "compile state is updated after success" asserts all fields. |
| 9 | Broken links are reported to console output | VERIFIED | Stage 8 prints each broken link via `pc.yellow()`. `compileCommand` prints `"{N} broken links remain (see warnings above)"` in yellow if count > 0. |
| 10 | Progress messages displayed during compilation | VERIFIED | Stages 1, 6, 7, 9 print: "Reading N raw sources...", "Compiling...", "Validating links...", "Writing N wiki pages...". Token summary printed at Stage 12. |
| 11 | Wikilinks in YAML frontmatter are properly quoted | VERIFIED | `stringifyFrontmatter()` uses `matter.stringify()` (gray-matter). Confirmed: `'[[raw/topic/book.md]]'` serializes as `'[[raw/topic/book.md]]'` with single quotes in YAML output — meets Obsidian 1.4+ requirement. |
| 12 | Prompt templates exist for all operation types | PARTIAL | Only `compile-reference.md` exists. Context decision doc (`02-CONTEXT.md`) explicitly defers other templates to their respective phases. Success criterion in ROADMAP says "one per operation type" — gap between stated criterion and scoped delivery. Requires human judgment. |

**Score:** 11/12 truths verified (12th is a scope/criterion mismatch, not a code bug)

---

### Required Artifacts

#### Plan 02-01 Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `kb-tools/src/lib/link-validator.ts` | VERIFIED | 123 lines. Exports `extractWikilinks`, `validateLinks`, `WikiLink`, `LinkValidationResult`. Regex `/\[\[([^\]]+?)\]\]/g`. Handles bare, path, display text, heading anchor forms. |
| `kb-tools/src/lib/index-generator.ts` | VERIFIED | 74 lines. Exports `generateMasterIndex`, `TopicSummary`. Alphabetically sorted table, gray-matter frontmatter serialization, `source: agent` header. |
| `kb-tools/src/lib/token-counter.ts` | VERIFIED | 87 lines. Exports `estimateTokens` (1.3x heuristic), `checkContextLimits` (100K/300K thresholds), `formatTokenSummary`. |
| `kb-tools/src/lib/prompt-loader.ts` | VERIFIED | 39 lines. Exports `loadPrompt`. Reads `{kbRoot}/prompts/{name}.md`, throws with "kb init" suggestion on ENOENT. |
| `kb-tools/src/types/index.ts` | VERIFIED | Contains `CompilePageSchema`, `CompileOutputSchema`, `CompilePage`, `CompileOutput`. Appended after existing schemas. |

#### Plan 02-02 Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `kb-tools/src/lib/llm.ts` | VERIFIED | 151 lines. Exports `callClaude`, `parseStructuredOutput`, `ClaudeResult`. Spawns `claude` with `--output-format json` and `--json-schema`. stdin pipe, stderr collection, exit code checking. |
| `kb-tools/src/lib/compiler.ts` | VERIFIED | 472 lines. Exports `compileTopic`, `CompileOptions`, `CompileResult`. All 12 stages implemented. Imports and uses all Plan 01 utility modules. |
| `kb-tools/src/prompts/compile-reference.md` | VERIFIED | 57 lines. Contains `# Compile Reference Wiki`, `[[concept-name]]` linking rules, `raw/{topic}` citation format, `connections.md`, `topic_index` output structure. Self-contained prompt template. |
| `kb-tools/tests/compile.test.ts` | VERIFIED | 237 lines. 7 integration tests with `vi.mock`. Tests: page creation, valid frontmatter, topic index, master index, compile state, missing topic error, connections.md. All 7 pass. |

#### Plan 02-03 Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `kb-tools/src/commands/compile.ts` | VERIFIED | 68 lines. Exports `compileCommand`. Calls `loadConfig()`, `compileTopic()`. Handles `--prompt` and `--json` flags. Colored output via picocolors. |
| `kb-tools/src/cli.ts` | VERIFIED | 47 lines. Imports `compileCommand`. Registers `.command('compile').argument('<topic>').option('--prompt').option('--json').action(compileCommand)`. |
| `kb-tools/src/commands/init.ts` | VERIFIED | 231 lines. Step 5b copies `compile-reference.md` from source tree to vault `prompts/` directory via `url.fileURLToPath(import.meta.url)`. Falls back to hardcoded minimal prompt if source path fails. |

---

### Key Link Verification

#### Plan 02-01 Key Links

| From | To | Via | Status | Evidence |
|------|-----|-----|--------|----------|
| `link-validator.ts` | filesystem | `existingFiles.has(targetNormalized)` | VERIFIED | Line 114: `if (existingFiles.has(targetNormalized) \|\| existingFiles.has(link.target))` |
| `index-generator.ts` | `frontmatter.ts` | `TopicSummary` type for metadata | VERIFIED | `TopicSummary` interface defined in index-generator.ts, consumed by compiler.ts Stage 11 which reads frontmatter to populate it |
| `prompt-loader.ts` | filesystem | `fs.readFile` from `kbRoot/prompts/` | VERIFIED | Line 30: `return await fs.readFile(promptPath, 'utf8')` where `promptPath = path.join(kbRoot, 'prompts', promptName + '.md')` |

#### Plan 02-02 Key Links

| From | To | Via | Status | Evidence |
|------|-----|-----|--------|----------|
| `compiler.ts` | `llm.ts` | `callClaude()` | VERIFIED | Line 210: `const claudeResult = await callClaude(fullPrompt, jsonSchema)` |
| `compiler.ts` | `link-validator.ts` | `extractWikilinks()` and `validateLinks()` | VERIFIED | Lines 235-236: `const allLinks = extractWikilinks(allContent)` / `let validation = validateLinks(allLinks, augmentedFiles, kbRoot)` |
| `compiler.ts` | `safety.ts` | `safeWrite()` | VERIFIED | Line 342: `await safeWrite(file.path, file.content, vaultPath)` |
| `compiler.ts` | `safety.ts` | `safeDelete()` (rollback) | VERIFIED | Line 349: `await safeDelete(writtenPath, vaultPath)` in catch block |
| `compiler.ts` | `index-generator.ts` | `generateMasterIndex()` | VERIFIED | Line 422: `const masterIndexContent = generateMasterIndex(topicSummaries)` |
| `compiler.ts` | `state.ts` | `writeState()` | VERIFIED | Line 385: `await writeState(statePath, state)` |

#### Plan 02-03 Key Links

| From | To | Via | Status | Evidence |
|------|-----|-----|--------|----------|
| `compile.ts` command | `compiler.ts` | `compileTopic()` | VERIFIED | Line 46: `const result = await compileTopic(topic, config.vault_path, compileOptions)` |
| `compile.ts` command | `config.ts` | `loadConfig()` | VERIFIED | Line 31: `config = await loadConfig()` |
| `cli.ts` | `compile.ts` | import + register | VERIFIED | Line 17: `import { compileCommand } from './commands/compile.js'` / Lines 39-45: `.command('compile')...action(compileCommand)` |
| `init.ts` | `compile-reference.md` | reads source file, copies to vault | VERIFIED | Lines 171-176: reads from `path.join(...dirname..., '..', 'prompts', 'compile-reference.md')`, writes to `path.join(kbRoot, 'prompts', 'compile-reference.md')` |

---

### Requirements Coverage

| Requirement | Plans | Description | Status | Evidence |
|-------------|-------|-------------|--------|----------|
| COMP-01 | 02-02, 02-03 | User can compile topic's raw sources via configurable prompt template | SATISFIED | `kb compile <topic>` registered, `--prompt` flag wired, `compileTopic()` loads prompt template |
| COMP-02 | 02-02 | Compilation produces well-organized wiki articles with concept-based page boundaries | SATISFIED | LLM instructed via `compile-reference.md` to create concept-based pages; `CompilePageSchema` enforces filename, concepts, content structure |
| COMP-03 | 02-02 | Every compiled wiki page has correct YAML frontmatter | SATISFIED | Stage 9 of compiler constructs Frontmatter with all 5 fields; integration test "compiled pages have valid frontmatter" passes Zod validation |
| COMP-04 | 02-01 | Compilation generates wikilinks between related concepts within same topic | SATISFIED | Prompt template instructs LLM to use `[[concept-name]]` for within-topic links; augmented file set adds bare names for within-topic resolution |
| COMP-05 | 02-01 | Compilation generates wikilinks from wiki pages back to raw source files | SATISFIED | Prompt template requires "Every page MUST cite at least one raw source using `[[raw/{topic}/path/to/source\|Display Name]]` format" |
| COMP-06 | 02-02 | Per-topic index regenerated after every compile | SATISFIED | Stage 9 writes `index/{topic}-index.md`; LLM generates topic_index content in compile output |
| COMP-07 | 02-01 | Master index regenerated after every compile | SATISFIED | Stage 11 scans all topic indexes, calls `generateMasterIndex()`, writes `index/master-index.md` |
| COMP-08 | 02-01, 02-03 | Prompt templates are self-contained markdown files in prompts/ | PARTIAL | `compile-reference.md` exists and is self-contained. Other templates (compile-learning, query, health-check, report) are explicitly deferred to later phases per `02-CONTEXT.md`. ROADMAP success criterion says "one per operation type" — only 1 of 5 types delivered in Phase 2. |
| LINK-01 | 02-01 | Every wikilink in compiled output validated against actual files before writing | SATISFIED | Stages 7-8: `extractWikilinks()` + `validateLinks()` against vault file set; pages not written until validation completes (with retry on broken links) |
| LINK-02 | 02-01, 02-03 | Unresolvable links flagged in validation report | SATISFIED | Stage 8 prints each broken link with reason via `pc.yellow()`; `compileCommand` prints summary count at end |
| LINK-03 | 02-01 | Cross-topic wikilinks use full paths | SATISFIED | Prompt template specifies: "Cross-topic links: `[[wiki/other-topic/reference/concept-name]]` (full path from kb root)"; validator checks against full vault file set |
| LINK-04 | 02-01 | Wikilinks in YAML frontmatter are properly quoted per Obsidian 1.4+ | SATISFIED | `stringifyFrontmatter()` uses `gray-matter.stringify()` which automatically quotes values containing `[[` with single quotes — confirmed by runtime test |

**Requirements summary:** 11/12 fully satisfied. COMP-08 is partially satisfied (1 of 5 prompt types delivered) with scope explicitly deferred in planning context.

---

### Anti-Patterns Found

No blockers or warnings found. Scanned all 11 source files modified in this phase:
- No TODO/FIXME/HACK/PLACEHOLDER comments
- No stub return patterns (`return null`, `return {}`, `return []`) in business logic paths
- No empty handlers or placeholder implementations
- No console.log-only function bodies

The one hardcoded fallback in `init.ts` (lines 178-185) is a legitimate defensive fallback for production deployment edge cases, not a stub.

---

### Human Verification Required

#### 1. End-to-End Live Compilation

**Test:** Set up an Obsidian vault with 2-3 raw source files in `kb/raw/test-topic/`, then run:
```bash
cd kb-tools
npx tsx src/cli.ts init --vault-path /path/to/vault
mkdir -p /path/to/vault/kb/raw/test-topic
# Add 2-3 markdown files to raw/test-topic/
npx tsx src/cli.ts compile test-topic
```
**Expected:** Progress output appears (Reading N raw sources... / Compiling... / Validating links... / Writing N wiki pages... / Token summary). Wiki pages are created in `kb/wiki/test-topic/reference/`. `connections.md` exists. Topic index at `kb/index/test-topic-index.md`. Master index at `kb/index/master-index.md`. No error exit.
**Why human:** All integration tests mock the LLM subprocess. Real compilation requires a live Claude subscription and produces real output quality that cannot be asserted in CI.

#### 2. Wikilink Resolution in Obsidian

**Test:** Open the generated vault in Obsidian. Click wikilinks in compiled wiki pages.
**Expected:** `[[concept-name]]` bare links navigate to other concept pages within the same topic. `[[raw/topic/filename]]` links navigate to raw source files. Cross-topic links (`[[wiki/other-topic/reference/concept]]`) resolve if that topic exists.
**Why human:** Obsidian's wikilink resolver cannot be tested programmatically — it depends on vault index behavior inside the Obsidian application.

#### 3. COMP-08 Scope Judgment

**Test:** Review whether Phase 2 correctly satisfies COMP-08 given that only `compile-reference.md` is delivered.
**Context:** ROADMAP success criterion 5 says "Prompt templates exist as self-contained markdown files in prompts/ — one per operation type." Only `compile-reference.md` is created. `02-CONTEXT.md` explicitly states "Only compile-reference.md created in Phase 2; other prompts belong to their respective phases." REQUIREMENTS.md marks COMP-08 as "Complete" for Phase 2.
**Expected:** Owner confirms whether COMP-08 is considered satisfied by the compile-reference.md delivery alone, or whether REQUIREMENTS.md traceability table needs updating.
**Why human:** This is a requirements scoping decision, not a code correctness issue.

---

### Gaps Summary

No functional gaps block the phase goal. The compilation pipeline is fully implemented and wired end-to-end:

- All utility modules (link-validator, index-generator, token-counter, prompt-loader) are substantive, tested, and wired into the compiler.
- The compiler orchestrator executes all 12 stages including atomic rollback and compile state updates.
- The `kb compile <topic>` CLI command is registered and wired to the pipeline.
- `kb init` copies the compile-reference.md prompt template to the vault.
- 80 tests pass across 10 test files. TypeScript compiles cleanly.

The only item requiring attention is a scope/criterion question around COMP-08: the ROADMAP success criterion mentions "one per operation type" for prompt templates, but Phase 2 intentionally delivers only `compile-reference.md` with the other templates deferred to later phases. This inconsistency between the success criterion wording and the scoping decision is flagged for human review — it does not block the functional goal.

---

_Verified: 2026-04-04T20:34:00Z_
_Verifier: Claude (gsd-verifier)_
