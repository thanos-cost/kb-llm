# Technology Stack

**Project:** LLM Knowledge Base System
**Researched:** 2026-04-04

## Architecture Context

This is NOT a typical web app. The system is a **CLI toolkit** that Claude Code invokes to manage a markdown knowledge base inside an Obsidian vault. The LLM (Claude) is the engine; the toolkit handles the plumbing: file discovery, frontmatter parsing, wikilink extraction, content hashing for incremental compilation, and file generation.

Key constraint: everything produces **plain markdown** that Obsidian reads natively. No database, no server, no build step for the end product. The tooling exists to help Claude Code orchestrate the compile pipeline efficiently.

## Recommended Stack

### Runtime

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Node.js | 22 LTS (installed: 22.20.0) | Runtime | Already installed on the machine. Node 22 LTS has active support through April 2026 and maintenance through April 2027. Includes native `fs.glob` (stable since 22.17.0), stable Fetch API, and native crypto. Node 24 is available but unnecessary for this project scope. | HIGH |
| TypeScript | ~5.7 | Type safety | TypeScript-first development. The CLI handles config schemas, frontmatter types, and file metadata -- all benefit from static types. Use `tsx` to run directly without a compile step during development. | HIGH |
| tsx | ^4.21 | TS runner | Zero-config TypeScript execution via esbuild. 2x faster than ts-node, no tsconfig gymnastics. Use for development; compile to JS for production if needed. Preferred over Node.js native `--experimental-strip-types` which lacks tsconfig path support. | HIGH |

### Core Libraries

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| gray-matter | ^4.0.3 | Frontmatter parsing | The standard. Used by Astro, Gatsby, VitePress, Eleventy, TinaCMS, and thousands more. Parses YAML frontmatter by default, can stringify back. Battle-tested with edge cases. Zero meaningful alternatives at this adoption level. | HIGH |
| commander | ^14.0 | CLI framework | Lightweight (zero deps), great TypeScript support, 500M+ weekly downloads. This project needs simple subcommands (`kb compile`, `kb status`, `kb hash`), not complex argument parsing. Commander is the right weight class -- Yargs is overkill, oclif is way too heavy. | HIGH |
| zod | ^4.3 | Schema validation | Validates frontmatter schemas, config files, and CLI input. TypeScript-first with automatic type inference from schemas -- one schema definition gives you both runtime validation and compile-time types. Used to enforce frontmatter discipline (every agent-written file must have correct metadata). | HIGH |
| picocolors | ^1.1 | Terminal output | 14x smaller than chalk, 2x faster. This CLI needs basic colors for status output (green for compiled, yellow for changed, red for errors). No truecolor or complex styling needed. | HIGH |

### Markdown and Wikilink Processing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Custom regex module | N/A | Wikilink extraction | Obsidian wikilinks follow a well-defined syntax: `[[target]]`, `[[target\|alias]]`, `[[target#heading]]`, `[[target#heading\|alias]]`. A focused regex module (50-100 lines) handles all cases. This is NOT a rendering pipeline -- we extract and insert links, not transform markdown to HTML. Using remark + remark-wiki-link would add a heavy AST pipeline for a task that is fundamentally string matching. | HIGH |
| gray-matter (above) | ^4.0.3 | Frontmatter read/write | Handles the frontmatter layer. Combined with our wikilink module, covers all markdown processing needs. | HIGH |

**Why NOT remark/unified:** The remark ecosystem (unified + remark-parse + remark-stringify + plugins) is designed for **markdown transformation pipelines** -- parse to AST, transform AST, serialize back. This project does not transform markdown. Claude writes the markdown content; the toolkit only needs to: (1) parse/write frontmatter, (2) extract wikilinks for graph analysis, (3) scan files for change detection. These are string-level operations, not AST operations. Adding remark would introduce ~15 packages for functionality we would use 5% of.

### File System and Hashing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Node.js `fs/promises` | Built-in | File operations | Native async file I/O. No external package needed. | HIGH |
| Node.js `fs.globSync` / `fs.glob` | Built-in (Node 22+) | File discovery | Native glob support, stable since Node 22.17.0. Eliminates need for `fast-glob` or `glob` npm packages. Pattern like `**/*.md` finds all markdown files in the vault. | HIGH |
| Node.js `crypto` | Built-in | Content hashing | `crypto.createHash('sha256')` on file content for incremental compilation. Compares current hash vs stored hash to detect changed files. No external package needed -- this is a core Node.js module. | HIGH |
| Node.js `path` | Built-in | Path manipulation | Resolving vault-relative paths, handling wikilink targets to filesystem paths. | HIGH |

### Incremental Compilation State

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Plain JSON file | N/A | Hash manifest | A `.kb-state.json` file stores `{ "raw/topic/file.md": "sha256hash", ... }`. On compile, hash each raw source, compare to manifest, process only changed/new files, update manifest. JSON is human-readable, git-diffable, and needs zero dependencies. SQLite or a database would be overkill for tracking file hashes. | HIGH |

### Testing

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Vitest | ^4.1 | Test framework | The modern standard for TypeScript testing. Native TypeScript support, fast execution, Jest-compatible API. Tests the CLI logic: frontmatter parsing, wikilink extraction, hash comparison, file discovery. | HIGH |

### Development

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| TypeScript | ~5.7 | Compiler | Type checking during development. `tsx` handles execution; `tsc --noEmit` handles type verification. | HIGH |
| tsx | ^4.21 | Dev runner | `tsx src/cli.ts compile topic-name` -- run TypeScript directly during development. | HIGH |
| Vitest | ^4.1 | Testing | See above. | HIGH |

## Project Structure

```
kb-tools/                          # The CLI toolkit (lives outside the vault)
  src/
    cli.ts                         # Entry point, commander setup
    commands/
      compile.ts                   # Compile pipeline orchestration
      status.ts                    # Show what's changed since last compile
      hash.ts                      # Regenerate hash manifest
      validate.ts                  # Validate frontmatter across vault
    lib/
      frontmatter.ts               # gray-matter wrappers, schema validation
      wikilinks.ts                 # Extract/insert [[wikilinks]] via regex
      hasher.ts                    # SHA-256 file hashing, manifest compare
      scanner.ts                   # File discovery via fs.glob
      vault.ts                     # Vault path resolution, topic structure
    types/
      index.ts                     # Shared TypeScript types
      frontmatter.ts               # Zod schemas for frontmatter
  tests/
    frontmatter.test.ts
    wikilinks.test.ts
    hasher.test.ts
  package.json
  tsconfig.json
  vitest.config.ts
```

**Why a separate `kb-tools/` directory?** The toolkit is development infrastructure, not vault content. It lives alongside or inside the project repo but NOT inside the Obsidian vault. The vault (`kb/`) contains only markdown that Obsidian reads. Mixing Node.js tooling into the vault would pollute Obsidian's file browser.

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Runtime | Node.js 22 | Deno, Bun | Already installed, proven ecosystem. Bun and Deno add friction for no meaningful benefit in a file-processing CLI. |
| Runtime | Node.js 22 | Node.js 24 | Node 22 is already installed and has all needed features (fs.glob, crypto, fs/promises). Upgrading adds risk for zero benefit. |
| TS Runner | tsx | ts-node | tsx is 2x faster, zero-config. ts-node requires more configuration and is slower. |
| TS Runner | tsx | Node native `--experimental-strip-types` | Native stripping lacks tsconfig.json path support and other features. tsx is more complete. |
| CLI Framework | commander | yargs | Yargs is more powerful but more complex. This project needs 4-5 simple subcommands, not advanced argument parsing. |
| CLI Framework | commander | oclif | Oclif is a full framework with scaffolding, plugins, manifests. Massive overkill for a focused CLI tool. |
| Frontmatter | gray-matter | remark-frontmatter | gray-matter is standalone and purpose-built. remark-frontmatter requires the entire unified/remark pipeline. |
| Frontmatter | gray-matter | manual YAML parse | gray-matter handles edge cases (excerpts, custom delimiters, stringify) that manual parsing misses. |
| Markdown processing | Custom regex | remark/unified | We don't transform markdown. We extract wikilinks and parse frontmatter. Regex is simpler, faster, and has zero dependencies. |
| Markdown processing | Custom regex | markdown-it + plugins | Same reasoning. We are not rendering markdown. |
| Wikilinks | Custom regex | @portaljs/remark-wiki-link | Pulls in remark dependency tree. Our wikilink needs are well-defined and bounded. |
| File glob | Node.js native `fs.glob` | fast-glob, glob npm | Node 22 has stable native glob. No external package needed. |
| Hashing | Node.js native `crypto` | hash-wasm, xxhash | crypto.createHash('sha256') is built-in and fast enough for hashing markdown files. We are hashing hundreds of files, not millions. |
| State storage | JSON file | SQLite, LevelDB | A hash manifest is a flat key-value map (filepath -> hash). JSON handles this trivially. Database overhead is unjustified. |
| Schema validation | zod | ajv, joi, yup | Zod is TypeScript-first with type inference. ajv is faster but requires separate type definitions. For validating frontmatter schemas, Zod's DX wins. |
| Terminal colors | picocolors | chalk | picocolors is 14x smaller and 2x faster. We only need basic colors. |
| Testing | Vitest | Jest | Vitest is the modern standard, native TypeScript support, faster. Jest works but requires more configuration for TypeScript. |

## What This Stack Does NOT Include (By Design)

| Excluded | Why |
|----------|-----|
| **Database (SQLite, Postgres)** | The vault IS the database. Markdown files are the storage. A JSON manifest tracks hashes. |
| **Vector database (Pinecone, ChromaDB)** | Wikilinks + indexes replace vector search. This is a core architectural decision. |
| **Web framework (Express, Fastify)** | No server. This is a CLI tool that reads/writes files. |
| **Bundler (esbuild, webpack)** | Not shipping to browsers. tsx runs TypeScript directly. If distribution is needed later, a simple `tsc` build suffices. |
| **ORM (Prisma, Drizzle)** | No database = no ORM. |
| **File watcher (chokidar)** | Compilation is user-triggered batch, not live-watching. Explicit design constraint from PROJECT.md. |
| **Markdown renderer** | Obsidian renders markdown. The toolkit processes metadata, not presentation. |
| **LLM SDK (Anthropic SDK)** | Claude Code IS the LLM interface. The toolkit doesn't call Claude APIs -- Claude Code calls the toolkit. |

## Installation

```bash
# Initialize project
mkdir kb-tools && cd kb-tools
npm init -y

# Core dependencies
npm install gray-matter commander zod picocolors

# Dev dependencies
npm install -D typescript tsx vitest @types/node
```

**Total production dependencies: 4 packages.** This is intentionally minimal. Node.js built-ins handle file I/O, globbing, hashing, and path resolution.

## Key Design Decisions

### Why So Few Dependencies?

This project's core operations are:
1. **Scan files** -- `fs.glob` (built-in)
2. **Read/write files** -- `fs/promises` (built-in)
3. **Parse frontmatter** -- gray-matter (battle-tested standard)
4. **Extract wikilinks** -- regex (well-defined syntax, ~50 lines)
5. **Hash content** -- `crypto` (built-in)
6. **CLI interface** -- commander (lightweight standard)
7. **Validate schemas** -- zod (TypeScript-native)
8. **Pretty output** -- picocolors (tiny)

Every other operation (writing markdown content, deciding what to compile, generating wiki pages) is done by Claude Code directly. The toolkit is plumbing, not the engine.

### Why Not a Full Markdown Processing Pipeline?

The LLM writes markdown. The toolkit manages metadata and state. The two concerns are cleanly separated:

- **Claude Code** reads raw sources, applies prompt templates, writes wiki pages with frontmatter and wikilinks
- **kb-tools** scans for changes, validates frontmatter, extracts link graphs, tracks compilation state

This means the toolkit never needs to parse markdown into an AST, transform it, and serialize it back. It needs to parse the YAML header (gray-matter) and find `[[wikilinks]]` in the body (regex). That's it.

## Sources

- [Node.js 22 release announcement](https://nodejs.org/en/blog/announcements/v22-release-announce) -- confirms fs.glob availability
- [Node.js fs.glob documentation](https://nodejs.org/api/fs.html) -- stable in Node 22.17.0
- [gray-matter on npm](https://www.npmjs.com/package/gray-matter) -- v4.0.3, used by Astro, Gatsby, VitePress, etc.
- [commander on npm](https://www.npmjs.com/package/commander) -- v14.0.3
- [tsx on npm](https://www.npmjs.com/package/tsx) -- v4.21.0, esbuild-powered TypeScript execution
- [Zod release notes](https://zod.dev/v4) -- v4.3.6
- [Vitest](https://vitest.dev/) -- v4.1.2
- [picocolors on GitHub](https://github.com/alexeyraspopov/picocolors) -- 14x smaller than chalk
- [Obsidian wikilink syntax](https://joschua.io/posts/2023/06/01/regex-for-obsidian-links/) -- regex patterns for wikilink extraction
- [Node.js crypto documentation](https://nodejs.org/api/crypto.html) -- built-in SHA-256 hashing
- [LogRocket: tsx vs ts-node vs native](https://blog.logrocket.com/running-typescript-node-js-tsx-vs-ts-node-vs-native/) -- tsx performance comparison
- [Karpathy LLM Knowledge Bases](https://venturebeat.com/data/karpathy-shares-llm-knowledge-base-architecture-that-bypasses-rag-with-an/) -- architectural inspiration
