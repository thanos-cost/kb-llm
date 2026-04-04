# Phase 1: Foundation and Safety - Research

**Researched:** 2026-04-04
**Domain:** CLI scaffolding, YAML frontmatter schema validation, compile state management, file safety guards
**Confidence:** HIGH

## Summary

Phase 1 establishes the foundation that every subsequent phase depends on: the folder structure inside the Obsidian vault, the frontmatter schema contract, the compile state file format, the README skill file, and the raw source protection boundary. This is a greenfield project -- no existing code, no existing vault structure. The technology stack (Node.js 22, TypeScript, commander, zod, gray-matter, picocolors) has been validated in prior research with current versions confirmed.

The primary technical challenges in this phase are: (1) designing the Zod frontmatter schema so it's strict enough to prevent drift but flexible enough to evolve, (2) implementing atomic file writes so partial compilation failures leave no corrupted files, and (3) building a path guard function that reliably blocks writes to `raw/` across all code paths. None of these are novel problems -- well-established patterns exist for each.

**Primary recommendation:** Build the CLI toolkit (`kb-tools/`) with commander subcommands, implement the frontmatter schema with Zod v4, create a `safeWrite()` function that enforces the raw boundary and writes atomically, and write comprehensive tests for all safety-critical paths.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- A config file (`.kbrc.json` or similar) at the CLI project root stores `vault_path` pointing to the Obsidian vault location on disk
- `kb init` prompts for vault path on first run and writes the config
- CLI reads this config on every invocation to resolve paths
- The `kb/` folder is created inside the vault at `{vault_path}/kb/`
- Subcommand pattern via commander: `kb init`, `kb compile <topic>`, `kb status`, `kb validate`
- Standard CLI conventions: `--help`, `--version`, exit codes for success/failure
- JSON output mode (`--json`) for programmatic consumption by Claude Code
- `.compile-state.json` lives inside `kb/` alongside the content it tracks
- Gitignored -- it's derived state, not source content
- Can be regenerated from scratch by re-hashing all raw source files
- Tracks: file path to SHA-256 hash, prompt hashes, compile timestamps, source-to-wiki contribution maps
- Empty state (`{}`) for a fresh vault; populated after first compile
- README.md is full operation routing -- describes every operation, when to use it, and which prompt file to use
- Includes: folder structure conventions, frontmatter rules, linking rules, what agents must never do
- Single entry point for both Claude Code and Claude Cowork
- Written once during `kb init`, updated if conventions change
- Every write operation checks target path -- any path starting with `raw/` is rejected with an error
- Enforced in code (a guard function), not just by convention
- Compiled output is written atomically: write to temp file, validate, then move to final location
- Failed compilations leave no partial files in `wiki/` or `index/`

### Claude's Discretion
- Exact config file naming (`.kbrc.json` vs `kb.config.json` vs similar)
- Internal module structure of the CLI toolkit
- Error message wording and formatting
- How to handle edge cases like missing vault path or corrupted state file

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| FOUND-01 | System scaffolds the `kb/` folder structure inside an Obsidian vault with `raw/`, `wiki/`, `index/`, `prompts/`, `reports/` directories | Commander `init` subcommand creates directories using `fs.mkdir` with `recursive: true`. Config file stores vault path. |
| FOUND-02 | README.md at `kb/` root serves as the master skill file -- describes conventions, operations, and routing for any LLM agent | Static markdown template written during `kb init`. Content defined by project spec. |
| FOUND-03 | Frontmatter schema is defined and enforced (source, view, compiled date, raw_sources, concepts) via Zod validation | Zod v4 `z.object()` with `z.enum()`, `z.array()`, `z.string()`. gray-matter parses YAML, Zod validates the `data` object. |
| FOUND-04 | Compilation state file (`.compile-state.json`) tracks file hashes, prompt hashes, and compile timestamps | JSON file with versioned schema. Node.js `crypto.createHash('sha256')` for hashing. Read/write via `fs/promises`. |
| SAFE-01 | The system never modifies, moves, or deletes files in `raw/` -- this is an inviolable boundary | Path guard function checks resolved absolute paths before any write/delete/rename operation. All file writes go through this guard. |
| SAFE-02 | Compiled output is written atomically -- partial compilation failures do not leave corrupted wiki pages | Write to temp file in same directory, validate content, then `fs.rename()` to final path. Cleanup temp on failure. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js | 22.20.0 (installed) | Runtime | Already installed. Native `fs.glob`, `crypto`, `fs/promises`. LTS through April 2027. |
| TypeScript | ~5.7 | Type safety | Frontmatter types, config schemas, CLI types all benefit from static types. |
| tsx | ^4.21.0 | TS runner | Zero-config TypeScript execution. 2x faster than ts-node. Used for development. |
| commander | ^14.0.3 | CLI framework | Lightweight, zero deps, great TypeScript support. Subcommand pattern for `kb init`, `kb validate`, `kb status`. |
| zod | ^4.3.6 | Schema validation | TypeScript-first with `z.infer<>` for automatic type inference. Validates frontmatter, config, and compile state. |
| gray-matter | ^4.0.3 | Frontmatter parsing | The standard for YAML frontmatter. Used by Astro, Gatsby, VitePress, Eleventy. Parses and stringifies. |
| picocolors | ^1.1.1 | Terminal colors | 14x smaller than chalk, 2x faster. Basic status output only. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| write-file-atomic | ^7.0.1 | Atomic writes | For SAFE-02 requirement. Handles temp file + rename pattern with cross-platform support. Adds minimal overhead. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| write-file-atomic | Manual temp+rename | write-file-atomic handles edge cases (permissions, cleanup on crash, Windows). Manual is fine on macOS but less robust. Use the library -- it's tiny and battle-tested. |
| Zod v4 | Zod v3 | Zod v4 is stable and current. No reason to use v3. v4 has better performance and TypeScript inference. |
| gray-matter | Manual YAML.parse | gray-matter handles edge cases (custom delimiters, excerpts, stringify back). Manual parsing misses edge cases. |

**Installation:**
```bash
mkdir kb-tools && cd kb-tools
npm init -y

# Core dependencies
npm install gray-matter commander zod picocolors write-file-atomic

# Dev dependencies
npm install -D typescript tsx vitest @types/node
```

## Architecture Patterns

### Recommended Project Structure
```
kb-tools/                          # CLI toolkit (lives outside the Obsidian vault)
  src/
    cli.ts                         # Entry point, commander setup, subcommand registration
    commands/
      init.ts                      # kb init -- create vault structure, write config
      validate.ts                  # kb validate -- check frontmatter across vault
      status.ts                    # kb status -- show what's changed since last compile
    lib/
      config.ts                    # Config file read/write, vault path resolution
      frontmatter.ts               # Zod schema, parse/validate/stringify helpers
      state.ts                     # .compile-state.json read/write/update
      vault.ts                     # Vault path resolution, folder structure creation
      safety.ts                    # Raw boundary guard, atomic write wrapper
    types/
      index.ts                     # Shared TypeScript types
  tests/
    frontmatter.test.ts            # Schema validation tests
    safety.test.ts                 # Raw boundary and atomic write tests
    state.test.ts                  # Compile state read/write tests
    config.test.ts                 # Config file tests
    init.test.ts                   # Init command integration test
  package.json
  tsconfig.json
  vitest.config.ts
```

### Pattern 1: Central Write Guard (Raw Boundary Protection)
**What:** A single `safeWrite()` function that ALL file write operations in the system go through. It resolves the target path to an absolute path, checks if it falls within `raw/`, and rejects if so. Then it delegates to atomic write.
**When to use:** Every write, rename, move, or delete operation in the entire codebase.
**Example:**
```typescript
// Source: Derived from SAFE-01 requirement + Node.js path resolution
import path from 'node:path';
import writeFileAtomic from 'write-file-atomic';

export class RawBoundaryError extends Error {
  constructor(targetPath: string) {
    super(`Write rejected: ${targetPath} is inside raw/ (protected boundary)`);
    this.name = 'RawBoundaryError';
  }
}

export function assertNotRaw(targetPath: string, vaultPath: string): void {
  const resolved = path.resolve(targetPath);
  const rawDir = path.resolve(vaultPath, 'kb', 'raw');

  if (resolved.startsWith(rawDir + path.sep) || resolved === rawDir) {
    throw new RawBoundaryError(targetPath);
  }
}

export async function safeWrite(
  targetPath: string,
  content: string,
  vaultPath: string
): Promise<void> {
  assertNotRaw(targetPath, vaultPath);
  await writeFileAtomic(targetPath, content, { encoding: 'utf8' });
}
```

### Pattern 2: Schema-First Frontmatter Validation
**What:** Define the frontmatter schema once in Zod, derive TypeScript types from it, and validate every parsed frontmatter object before accepting it.
**When to use:** After every gray-matter parse, before every gray-matter stringify.
**Example:**
```typescript
// Source: Zod v4 docs + gray-matter API + project spec frontmatter convention
import { z } from 'zod';
import matter from 'gray-matter';

export const FrontmatterSchema = z.object({
  source: z.literal('agent'),
  view: z.enum(['reference', 'learning']),
  compiled: z.string(),  // ISO date string "2026-04-04"
  raw_sources: z.array(z.string()).min(1),
  concepts: z.array(z.string()).min(1),
});

export type Frontmatter = z.infer<typeof FrontmatterSchema>;

export function parseFrontmatter(markdown: string) {
  const { data, content } = matter(markdown);
  const result = FrontmatterSchema.safeParse(data);

  if (!result.success) {
    return { success: false as const, error: result.error, content };
  }

  return { success: true as const, data: result.data, content };
}

export function stringifyFrontmatter(
  frontmatter: Frontmatter,
  content: string
): string {
  return matter.stringify(content, frontmatter);
}
```

### Pattern 3: Versioned State File
**What:** The `.compile-state.json` includes a version field so the format can evolve without breaking existing vaults.
**When to use:** Every state file read/write.
**Example:**
```typescript
// Source: ARCHITECTURE.md state file structure + CONTEXT.md decisions
import { z } from 'zod';

const SourceEntrySchema = z.object({
  hash: z.string(),
  compiled_at: z.string(),
  contributed_to: z.array(z.string()),
});

const TopicStateSchema = z.object({
  sources: z.record(z.string(), SourceEntrySchema),
  prompt_hash: z.record(z.string(), z.string()),
});

export const CompileStateSchema = z.object({
  version: z.literal(1),
  last_compile: z.string().optional(),
  topics: z.record(z.string(), TopicStateSchema),
});

export type CompileState = z.infer<typeof CompileStateSchema>;

export const EMPTY_STATE: CompileState = {
  version: 1,
  topics: {},
};
```

### Pattern 4: Config File with Vault Path
**What:** A JSON config file at the CLI project root stores the vault path. `kb init` creates it interactively.
**When to use:** Every CLI invocation reads this config to resolve vault paths.
**Example:**
```typescript
// Source: CONTEXT.md vault path configuration decision
import { z } from 'zod';
import fs from 'node:fs/promises';
import path from 'node:path';

const ConfigSchema = z.object({
  vault_path: z.string(),
});

export type Config = z.infer<typeof ConfigSchema>;

const CONFIG_FILENAME = '.kbrc.json';

export async function loadConfig(): Promise<Config> {
  const configPath = path.resolve(CONFIG_FILENAME);
  const raw = await fs.readFile(configPath, 'utf8');
  const parsed = JSON.parse(raw);
  return ConfigSchema.parse(parsed);
}

export async function saveConfig(config: Config): Promise<void> {
  const configPath = path.resolve(CONFIG_FILENAME);
  await fs.writeFile(configPath, JSON.stringify(config, null, 2) + '\n');
}
```

### Anti-Patterns to Avoid
- **Skipping the write guard for "known safe" paths:** Every write goes through `safeWrite()`, no exceptions. The moment you add a shortcut, a future code path will bypass the guard.
- **Parsing frontmatter without Zod validation:** gray-matter returns an untyped `data` object. Always validate with the Zod schema before using the data. This catches drift early.
- **Hardcoding vault paths:** Always resolve from the config file. Hardcoded paths break on different machines.
- **Writing `.compile-state.json` without the version field:** The version field enables future schema migrations. Start with `version: 1` from day one.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| YAML frontmatter parsing | Manual `---` splitting + `yaml.parse()` | gray-matter | Handles edge cases: empty frontmatter, custom delimiters, excerpt extraction, stringify back. Battle-tested in millions of projects. |
| Schema validation | Manual `if/else` type checking | Zod v4 | Type inference via `z.infer<>` eliminates duplication between runtime validation and TypeScript types. Error messages are structured and actionable. |
| Atomic file writes | Manual `writeFile` + `rename` | write-file-atomic | Handles cross-platform edge cases, permission preservation, cleanup on crash. Tiny package, no reason to reimplement. |
| CLI argument parsing | Manual `process.argv` parsing | commander v14 | Handles `--help`, `--version`, subcommands, options, error messages. Zero deps, TypeScript-native. |
| Terminal colors | ANSI escape codes | picocolors | Cross-platform color support, auto-detection of color support. 14x smaller than chalk. |
| SHA-256 hashing | Third-party hash library | Node.js `crypto.createHash` | Built-in, zero deps, proven. Hashing markdown files does not need exotic performance. |
| File glob patterns | `fast-glob` or `glob` npm | Node.js `fs.glob` (built-in since 22.17) | Native, zero deps, stable. Works for `**/*.md` patterns. |

**Key insight:** This phase is plumbing. Every component has a well-tested solution in the Node.js ecosystem or stdlib. The value is in correct wiring, not clever implementation.

## Common Pitfalls

### Pitfall 1: Frontmatter Schema Drift
**What goes wrong:** Over time, different compilation runs produce inconsistent frontmatter. Some pages use `compiled_date`, others use `compiled`. Some use ISO dates, others use human-readable dates.
**Why it happens:** LLMs don't maintain state between runs. Without strict schema enforcement, the LLM will vary its output.
**How to avoid:** Define the Zod schema in Phase 1. Validate every frontmatter object against the schema before writing. Include a concrete frontmatter example in compilation prompts. Reject files that fail validation.
**Warning signs:** Obsidian property search returns incomplete results. Index generation produces inconsistent output.

### Pitfall 2: Wikilinks in YAML Frontmatter Need Quoting
**What goes wrong:** YAML treats `[[` as flow sequence indicators. Unquoted wikilinks in frontmatter break YAML parsing in Obsidian 1.4+.
**Why it happens:** `[[raw/topic/book]]` looks like valid YAML array syntax. Without quotes, YAML parsers misinterpret it.
**How to avoid:** Always wrap wikilink strings in double quotes in frontmatter values. The schema should enforce that `raw_sources` entries are quoted strings. gray-matter's stringify handles this correctly when values are passed as plain strings (it auto-quotes strings containing special characters).
**Warning signs:** YAML parsing errors when reading generated files. Obsidian shows raw YAML instead of rendered properties.

### Pitfall 3: Path Traversal Bypassing Raw Guard
**What goes wrong:** A path like `../raw/topic/file.md` or symbolic links could bypass a naive string-prefix check on the raw boundary.
**Why it happens:** String-based path checks without resolving to absolute paths miss traversal attacks.
**How to avoid:** Always use `path.resolve()` to get the absolute path before checking. Compare resolved absolute paths, not relative strings. Check both the target path AND any intermediate directories.
**Warning signs:** Files appearing in `raw/` after compilation operations.

### Pitfall 4: Config File Not Found on First Run
**What goes wrong:** Running any command before `kb init` fails because the config file does not exist.
**Why it happens:** The config file is created by `kb init`, but users might try `kb status` first.
**How to avoid:** Every command except `init` checks for the config file and produces a clear error: "No configuration found. Run `kb init` first." Use a consistent `loadConfig()` function that throws a user-friendly error.
**Warning signs:** Cryptic `ENOENT` errors instead of actionable guidance.

### Pitfall 5: Compile State Corruption
**What goes wrong:** A crash during compile state write leaves a malformed JSON file. The next run cannot parse the state and fails.
**Why it happens:** JSON is not crash-safe -- if the process dies mid-write, you get partial JSON.
**How to avoid:** Write `.compile-state.json` using the same atomic write pattern (write-file-atomic). If the state file is corrupt or missing, treat it as empty state and rebuild from scratch by re-hashing all source files. Log a warning when recovering.
**Warning signs:** `SyntaxError: Unexpected end of JSON` when reading state file.

## Code Examples

Verified patterns from official sources.

### Commander CLI Setup with Subcommands
```typescript
// Source: commander v14 docs (https://github.com/tj/commander.js)
import { Command } from 'commander';

const program = new Command();

program
  .name('kb')
  .description('LLM Knowledge Base CLI toolkit')
  .version('0.1.0');

program
  .command('init')
  .description('Initialize kb/ folder structure in an Obsidian vault')
  .action(async () => {
    // Implementation in commands/init.ts
  });

program
  .command('validate')
  .description('Validate frontmatter across all wiki pages')
  .option('--json', 'Output results as JSON')
  .action(async (options) => {
    // Implementation in commands/validate.ts
  });

program
  .command('status')
  .description('Show what has changed since last compile')
  .option('--json', 'Output results as JSON')
  .action(async (options) => {
    // Implementation in commands/status.ts
  });

program.parse();
```

### gray-matter Parse and Stringify
```typescript
// Source: gray-matter README (https://github.com/jonschlinkert/gray-matter)
import matter from 'gray-matter';

// Parse frontmatter from markdown string
const file = matter('---\nsource: agent\nview: reference\n---\n# Content here');
// file.data  => { source: 'agent', view: 'reference' }
// file.content => '# Content here'

// Stringify frontmatter back to markdown
const output = matter.stringify('# Content here', {
  source: 'agent',
  view: 'reference',
  compiled: '2026-04-04',
  raw_sources: ['\"[[raw/topic/books/book-a]]\"'],
  concepts: ['concept-x', 'concept-y'],
});
// Returns: ---\nsource: agent\nview: reference\n...\n---\n# Content here
```

### SHA-256 File Hashing
```typescript
// Source: Node.js crypto docs (https://nodejs.org/api/crypto.html)
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';

export async function hashFile(filePath: string): Promise<string> {
  const content = await fs.readFile(filePath, 'utf8');
  return createHash('sha256').update(content).digest('hex');
}

export async function hashString(content: string): Promise<string> {
  return createHash('sha256').update(content).digest('hex');
}
```

### Vault Folder Structure Creation
```typescript
// Source: Node.js fs/promises docs + project spec folder structure
import fs from 'node:fs/promises';
import path from 'node:path';

const KB_DIRS = ['raw', 'wiki', 'index', 'prompts', 'reports'] as const;

export async function createVaultStructure(vaultPath: string): Promise<void> {
  const kbRoot = path.join(vaultPath, 'kb');

  for (const dir of KB_DIRS) {
    await fs.mkdir(path.join(kbRoot, dir), { recursive: true });
  }
}
```

### Zod Frontmatter Validation with Error Formatting
```typescript
// Source: Zod v4 docs (https://zod.dev/api)
import { z } from 'zod';

const FrontmatterSchema = z.object({
  source: z.literal('agent'),
  view: z.enum(['reference', 'learning']),
  compiled: z.string().regex(/^\d{4}-\d{2}-\d{2}$/,
    'Must be ISO date format: YYYY-MM-DD'),
  raw_sources: z.array(z.string()).min(1,
    'Must have at least one raw source'),
  concepts: z.array(z.string()).min(1,
    'Must have at least one concept'),
});

// Validate with structured error output
function validateFrontmatter(data: unknown) {
  const result = FrontmatterSchema.safeParse(data);

  if (!result.success) {
    const errors = result.error.issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return { valid: false as const, errors };
  }

  return { valid: true as const, data: result.data };
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Zod v3 `z.object()` | Zod v4 `z.object()` (same API, better performance) | 2025 | Drop-in upgrade, faster validation, better error messages |
| `fast-glob` / `glob` npm | `fs.glob` / `fs.globSync` built-in | Node.js 22.17.0 (2024) | One fewer dependency. Same glob patterns. |
| chalk for terminal colors | picocolors | 2023+ | 14x smaller, 2x faster, same API for basic use cases |
| ts-node for TypeScript execution | tsx | 2024+ | 2x faster, zero config, esbuild-powered |
| Jest for TypeScript testing | Vitest | 2024+ | Native TypeScript, faster execution, Jest-compatible API |

**Deprecated/outdated:**
- `fs.exists()` -- deprecated in Node.js. Use `fs.access()` or try/catch with `fs.stat()`.
- `--experimental-strip-types` in Node.js -- works but lacks tsconfig path support. Use tsx instead.

## Open Questions

1. **Config file naming**
   - What we know: User deferred to Claude's discretion. Options: `.kbrc.json`, `kb.config.json`, `.kb.json`
   - What's unclear: No strong convention exists for this specific case
   - Recommendation: Use `.kbrc.json` -- follows Unix `.xxxrc` convention (`.npmrc`, `.eslintrc`), concise, clear purpose

2. **`kb init` interactivity**
   - What we know: Must prompt for vault path on first run
   - What's unclear: Whether to use a library like `prompts` or `inquirer` for interactive input, or plain `readline`
   - Recommendation: Use Node.js built-in `readline/promises` -- single question (vault path), no dependency needed. Add `--vault-path <path>` flag for non-interactive use (Claude Code).

3. **README.md template content**
   - What we know: Must describe all operations, routing, conventions, and rules
   - What's unclear: Exact content will evolve as features are built
   - Recommendation: Write a comprehensive initial version based on the project spec. Mark sections for operations that don't exist yet as "Coming in Phase 2/3/4". Update the README as features are added.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.2 |
| Config file | `vitest.config.ts` (Wave 0 -- needs creation) |
| Quick run command | `npx vitest run --reporter=verbose` |
| Full suite command | `npx vitest run` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FOUND-01 | `kb init` creates `raw/`, `wiki/`, `index/`, `prompts/`, `reports/` inside vault | integration | `npx vitest run tests/init.test.ts -x` | Wave 0 |
| FOUND-02 | README.md exists at `kb/` root after init | integration | `npx vitest run tests/init.test.ts -x` | Wave 0 |
| FOUND-03 | Zod schema validates correct frontmatter, rejects malformed | unit | `npx vitest run tests/frontmatter.test.ts -x` | Wave 0 |
| FOUND-04 | `.compile-state.json` can be read/written (empty and populated) | unit | `npx vitest run tests/state.test.ts -x` | Wave 0 |
| SAFE-01 | Write to `raw/` path is blocked with error | unit | `npx vitest run tests/safety.test.ts -x` | Wave 0 |
| SAFE-02 | Atomic write: failed write leaves no partial file | unit | `npx vitest run tests/safety.test.ts -x` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run --reporter=verbose`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `vitest.config.ts` -- framework configuration
- [ ] `tsconfig.json` -- TypeScript configuration
- [ ] `package.json` -- project initialization with dependencies
- [ ] `tests/frontmatter.test.ts` -- covers FOUND-03 (schema validation)
- [ ] `tests/safety.test.ts` -- covers SAFE-01 (raw boundary) and SAFE-02 (atomic writes)
- [ ] `tests/state.test.ts` -- covers FOUND-04 (compile state)
- [ ] `tests/init.test.ts` -- covers FOUND-01, FOUND-02 (folder creation, README)
- [ ] `tests/config.test.ts` -- covers config file operations

## Sources

### Primary (HIGH confidence)
- [Zod v4 docs](https://zod.dev/api) -- schema definition, parse/safeParse, z.infer, z.enum, z.literal, z.object API
- [Zod v4 basics](https://zod.dev/basics) -- parse vs safeParse, error handling, type inference
- [gray-matter GitHub](https://github.com/jonschlinkert/gray-matter) -- parse, stringify, file object structure, options
- [commander.js GitHub](https://github.com/tj/commander.js/) -- subcommand pattern, TypeScript support, v14 API
- [Node.js fs docs](https://nodejs.org/api/fs.html) -- fs.glob, fs/promises, fs.rename
- [Node.js crypto docs](https://nodejs.org/api/crypto.html) -- createHash('sha256')
- [write-file-atomic npm](https://www.npmjs.com/package/write-file-atomic) -- atomic write API, v7.0.1

### Secondary (MEDIUM confidence)
- [Obsidian Forum: Wikilinks in YAML](https://forum.obsidian.md/t/wikilinks-in-yaml-front-matter/10052) -- Obsidian 1.4+ quoting requirements for wikilinks in frontmatter
- [Better Stack: Commander.js guide](https://betterstack.com/community/guides/scaling-nodejs/commander-explained/) -- subcommand patterns, TypeScript CLI patterns
- [LogRocket: tsx vs ts-node](https://blog.logrocket.com/running-typescript-node-js-tsx-vs-ts-node-vs-native/) -- tsx performance comparison
- [Vitest configuration docs](https://vitest.dev/config/) -- minimal setup for TypeScript projects

### Tertiary (LOW confidence)
- None -- all findings verified with primary or secondary sources

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all versions confirmed via `npm view`, all libraries are established standards with years of production use
- Architecture: HIGH -- patterns derived from project's own ARCHITECTURE.md and STACK.md research, cross-verified with official library docs
- Pitfalls: HIGH -- pitfalls documented in project's PITFALLS.md research, wikilink quoting issue verified via Obsidian Forum
- Validation: HIGH -- Vitest is the standard for TypeScript testing, test map directly mirrors requirements

**Research date:** 2026-04-04
**Valid until:** 2026-05-04 (stable domain -- CLI tooling, schema validation, file I/O)
