/**
 * `kb ingest <topic> <file>` command -- integrates a single new source into
 * an existing topic wiki.
 *
 * This is the "incremental build" counterpart to `kb compile`. While compile
 * processes ALL sources from scratch, ingest adds ONE source to the existing
 * wiki -- preserving content the user has already studied.
 *
 * The command displays per-page change summaries after ingestion, with
 * heavy-change warnings (>30%) shown inline in yellow per CONTEXT.md decisions.
 */

import { loadConfig } from '../lib/config.js';
import { ingestTopic, type IngestOptions } from '../lib/ingester.js';
import { HEAVY_CHANGE_THRESHOLD } from '../lib/change-detector.js';
import pc from 'picocolors';

/**
 * The ingest command handler. Called by Commander with the topic argument,
 * file argument, and parsed options.
 *
 * @param topic - The topic name (must have existing wiki pages in wiki/)
 * @param file - Path to the new source file to ingest
 * @param options - CLI flags: --prompt to override template, --model for LLM, --json for machine output
 */
export async function ingestCommand(
  topic: string,
  file: string,
  options: { prompt?: string; json?: boolean; model?: string },
): Promise<void> {
  // 1. Load config (same pattern as compile.ts)
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(err.message));
    }
    process.exit(1);
  }

  // 2. Build options
  const ingestOptions: IngestOptions = {};
  if (options.prompt) ingestOptions.promptName = options.prompt;
  if (options.model || config.model) ingestOptions.model = options.model ?? config.model;

  try {
    const result = await ingestTopic(topic, file, config.vault_path, ingestOptions);

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      // 3. Display per-page change summary (per CONTEXT.md decisions)
      const updated = result.changes.filter(c => !c.isNew);
      const created = result.changes.filter(c => c.isNew);

      if (updated.length > 0) {
        console.log('\nUpdated pages:');
        for (const page of updated) {
          // Heavy-change warning inline in yellow (per CONTEXT.md: "shown inline in yellow within the normal change list")
          const warning = page.changePercent > HEAVY_CHANGE_THRESHOLD
            ? pc.yellow(` (${page.changePercent}% changed -- heavy rewrite)`)
            : '';
          console.log(`  ${page.filename}.md: ${page.changelog}${warning}`);
        }
      }

      if (created.length > 0) {
        console.log('\nNew pages:');
        for (const page of created) {
          console.log(`  ${page.filename}.md: ${page.changelog}`);
        }
      }

      console.log('');
      console.log(pc.green('Ingestion complete'));
      console.log(`${result.pagesUpdated} pages updated, ${result.pagesCreated} pages created`);
      console.log(result.tokenSummary);

      if (result.brokenLinks > 0) {
        console.log(pc.yellow(`${result.brokenLinks} broken links remain (see warnings above)`));
      }
    }
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(`Ingestion failed: ${err.message}`));
    }
    process.exit(1);
  }
}
