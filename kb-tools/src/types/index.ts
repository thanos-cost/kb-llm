/**
 * Central schema and type definitions for kb-tools.
 *
 * All Zod schemas are defined here and TypeScript types are inferred from them.
 * This means there's a single source of truth -- the Zod schema IS the type.
 * No duplicate type definitions to keep in sync.
 *
 * Other modules import schemas for runtime validation and types for compile-time safety.
 */

import { z } from 'zod';

// --- Config Schema ---
// Stores the path to the user's Obsidian vault.
// Read from .kbrc.json on every CLI invocation.

export const ConfigSchema = z.object({
  vault_path: z.string().min(1, 'Vault path cannot be empty'),
});

export type Config = z.infer<typeof ConfigSchema>;

// --- Frontmatter Schema ---
// Every agent-generated wiki page must have this frontmatter.
// Enforces the contract from the project spec:
//   source: always 'agent' (distinguishes generated from user-written)
//   view: which compilation prompt was used
//   compiled: ISO date of last compilation
//   raw_sources: which raw files informed this page (min 1)
//   concepts: tagged concepts for filtering and indexing (min 1)

export const FrontmatterSchema = z.object({
  source: z.literal('agent'),
  view: z.enum(['reference', 'learning']),
  compiled: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be ISO date format: YYYY-MM-DD'),
  raw_sources: z.array(z.string()).min(1, 'Must have at least one raw source'),
  concepts: z.array(z.string()).min(1, 'Must have at least one concept'),
});

export type Frontmatter = z.infer<typeof FrontmatterSchema>;

// --- Compile State Schema ---
// Tracks which raw sources have been compiled, their content hashes,
// and which wiki pages they contributed to. This is the "build cache"
// that enables incremental compilation.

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

// The initial state for a fresh vault -- no topics compiled yet.
export const EMPTY_STATE: CompileState = {
  version: 1,
  topics: {},
};

// --- Compile Output Schema ---
// Defines the JSON structure returned by the LLM via --json-schema.
// Each page has a filename, concepts list, raw_sources list, and markdown content.

export const CompilePageSchema = z.object({
  filename: z.string().describe('Kebab-case filename without .md extension'),
  concepts: z.array(z.string()).min(1),
  raw_sources: z.array(z.string()).min(1),
  content: z.string().describe('Full markdown content of the wiki page (no frontmatter)'),
});

export const CompileOutputSchema = z.object({
  pages: z.array(CompilePageSchema).min(1),
  connections: z.object({
    content: z.string().describe('Full markdown content of connections.md'),
  }),
  topic_index: z.object({
    content: z.string().describe('Full markdown content of the topic index'),
  }),
});

export type CompilePage = z.infer<typeof CompilePageSchema>;
export type CompileOutput = z.infer<typeof CompileOutputSchema>;
