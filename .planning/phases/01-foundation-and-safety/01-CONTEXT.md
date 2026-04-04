# Phase 1: Foundation and Safety - Context

**Gathered:** 2026-04-04
**Status:** Ready for planning

<domain>
## Phase Boundary

Scaffold the `kb/` folder structure inside an Obsidian vault, define the frontmatter Zod schema, create the compile state file format, write the README.md skill file, and enforce the raw source protection boundary. This is the foundation that all compilation, querying, and indexing depends on.

</domain>

<decisions>
## Implementation Decisions

### Vault path configuration
- A config file (`.kbrc.json` or similar) at the CLI project root stores `vault_path` pointing to the Obsidian vault location on disk
- `kb init` prompts for vault path on first run and writes the config
- CLI reads this config on every invocation to resolve paths
- The `kb/` folder is created inside the vault at `{vault_path}/kb/`

### CLI invocation style
- Subcommand pattern via commander: `kb init`, `kb compile <topic>`, `kb status`, `kb validate`
- Claude Code invokes these commands programmatically; users can also run them directly in terminal
- Standard CLI conventions: `--help`, `--version`, exit codes for success/failure
- JSON output mode (`--json`) for programmatic consumption by Claude Code

### Compile state format and location
- `.compile-state.json` lives inside `kb/` alongside the content it tracks
- Gitignored — it's derived state, not source content
- Can be regenerated from scratch by re-hashing all raw source files
- Tracks: file path → SHA-256 hash, prompt hashes, compile timestamps, source-to-wiki contribution maps
- Empty state (`{}`) for a fresh vault; populated after first compile

### Skill file (README.md) scope
- Full operation routing — describes every operation, when to use it, and which prompt file to use
- Includes: folder structure conventions, frontmatter rules, linking rules, what agents must never do
- Single entry point for both Claude Code (engine operations) and Claude Cowork (Q&A operations)
- Written once during `kb init`, updated if conventions change

### Raw source protection
- Every write operation checks target path — any path starting with `raw/` is rejected with an error
- This is enforced in code (a guard function), not just by convention
- Compiled output is written atomically: write to temp file, validate, then move to final location
- Failed compilations leave no partial files in `wiki/` or `index/`

### Claude's Discretion
- Exact config file naming (`.kbrc.json` vs `kb.config.json` vs similar)
- Internal module structure of the CLI toolkit
- Error message wording and formatting
- How to handle edge cases like missing vault path or corrupted state file

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project architecture
- `.planning/PROJECT.md` — Core value, constraints, key decisions
- `.planning/research/ARCHITECTURE.md` — Component boundaries, data flows, build order, compile pipeline design
- `.planning/research/STACK.md` — Technology choices: Node.js 22, gray-matter, commander, zod, picocolors

### Schema and validation
- `.planning/research/PITFALLS.md` — Frontmatter schema drift prevention, wikilink validation requirements, compile state design
- `kb-project-spec.md` — Original spec with folder structure, frontmatter convention, link system, and prompt system definitions

### Requirements
- `.planning/REQUIREMENTS.md` — FOUND-01..04, SAFE-01..02 are this phase's scope

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None — greenfield project, no existing code

### Established Patterns
- None yet — this phase establishes the foundational patterns

### Integration Points
- The CLI toolkit lives in a `kb-tools/` directory (or similar) outside the Obsidian vault
- The vault (`kb/`) contains only markdown that Obsidian reads
- Node.js 22 LTS is already installed (v22.20.0)

</code_context>

<specifics>
## Specific Ideas

- The system follows the Karpathy "LLM Knowledge Bases" architecture — compression pyramid with indexes at top, wikis in middle, raw at bottom
- README.md should be written so that pointing any LLM agent at it gives them full understanding of how to operate the kb
- Frontmatter convention from spec: `source: agent`, `view: reference|learning`, `compiled: date`, `raw_sources: [list]`, `concepts: [list]`
- The `.compile-state.json` follows the compiler metaphor: raw sources are "source code," wiki pages are "build artifacts"

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-foundation-and-safety*
*Context gathered: 2026-04-04*
