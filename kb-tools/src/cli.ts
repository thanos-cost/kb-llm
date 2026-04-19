#!/usr/bin/env -S npx tsx
/**
 * CLI entry point for kb-tools.
 *
 * Uses Commander.js to register subcommands. Each command is implemented
 * in its own file under src/commands/ and imported here for registration.
 *
 * Usage:
 *   kb init --vault-path <path>   Create kb/ folder structure in an Obsidian vault
 *   kb validate                   Validate frontmatter across all wiki pages
 *   kb compile <topic>            Compile a topic's raw sources into wiki pages
 */

import { Command } from 'commander';
import { initCommand } from './commands/init.js';
import { validateCommand } from './commands/validate.js';
import { compileCommand } from './commands/compile.js';
import { convertCommand } from './commands/convert.js';
import { ingestCommand } from './commands/ingest.js';
import { queryCommand } from './commands/query.js';
import { lintCommand } from './commands/lint.js';
import { consolidateCommand } from './commands/consolidate.js';

const program = new Command();

program
  .name('kb')
  .description('LLM Knowledge Base CLI toolkit')
  .version('0.1.0');

program
  .command('init')
  .description('Initialize kb/ folder structure in an Obsidian vault')
  .option('--vault-path <path>', 'Path to the Obsidian vault (non-interactive)')
  .option('--json', 'Output results as JSON')
  .action(initCommand);

program
  .command('validate')
  .description('Validate frontmatter across all wiki pages')
  .option('--json', 'Output results as JSON')
  .action(validateCommand);

program
  .command('compile')
  .description('Compile a topic\'s raw sources into wiki pages')
  .argument('<topic>', 'Topic name (must match a directory in raw/)')
  .option('--prompt <name>', 'Prompt template name (default: compile)')
  .option('--model <model>', 'Claude model to use (e.g. opus, "opus[1m]" for 1M context)')
  .option('--json', 'Output results as JSON')
  .action(compileCommand);

program
  .command('convert')
  .description('Convert PDFs in a topic to structured markdown (enables section-level linking)')
  .argument('<topic>', 'Topic name (must match a directory in raw/)')
  .option('--model <model>', 'Claude model to use (e.g. opus, "opus[1m]" for 1M context)')
  .option('--force', 'Re-convert even if markdown already exists')
  .action(convertCommand);

program
  .command('ingest')
  .description('Ingest a single source into an existing topic wiki')
  .argument('<topic>', 'Topic name (must have existing wiki pages in wiki/)')
  .argument('<file>', 'Path to the new source file to ingest')
  .option('--prompt <name>', 'Prompt template name (default: ingest)')
  .option('--model <model>', 'Claude model to use (e.g. opus, "opus[1m]" for 1M context)')
  .option('--json', 'Output results as JSON')
  .action(ingestCommand);

program
  .command('query')
  .description('Query the knowledge base on a topic')
  .argument('<topic>', 'Topic name to query against')
  .argument('<question>', 'The question to answer (use quotes)')
  .option('--save', 'Save the result to {topic}/wiki/queries/ as a permanent wiki entry')
  .option('--prompt <name>', 'Prompt template name (default: query)')
  .option('--model <model>', 'Claude model to use')
  .option('--json', 'Output results as JSON')
  .action(queryCommand);

program
  .command('lint')
  .description('Audit a topic for gaps, staleness, orphans, and quality issues')
  .argument('<topic>', 'Topic name to audit')
  .option('--prompt <name>', 'Prompt template name (default: lint)')
  .option('--model <model>', 'Claude model to use')
  .option('--json', 'Output results as JSON')
  .action(lintCommand);

program
  .command('consolidate')
  .description('Merge multiple wiki pages into a single comprehensive page')
  .argument('<topic>', 'Topic name containing the pages')
  .argument('<pages...>', 'Page names to merge (without .md extension)')
  .option('--name <name>', 'Name for the merged page (default: first page name)')
  .option('--prompt <name>', 'Prompt template name (default: consolidate)')
  .option('--model <model>', 'Claude model to use')
  .option('--json', 'Output results as JSON')
  .action(consolidateCommand);

program.parse();
