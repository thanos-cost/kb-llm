/**
 * `kb consolidate <topic> <pages...>` command -- merges multiple wiki pages
 * covering overlapping concepts into a single comprehensive page.
 *
 * All unique content is preserved; only truly redundant passages are
 * deduplicated. Links across the entire vault are rewritten so nothing breaks.
 *
 * Example:
 *   kb consolidate personal-development-jung ego ego-and-consciousness ego-and-free-will
 *   kb consolidate personal-development-jung ego ego-and-consciousness --name ego-comprehensive
 */

import { loadConfig } from '../lib/config.js';
import { consolidateTopic, type ConsolidateOptions } from '../lib/consolidator.js';
import pc from 'picocolors';

/**
 * The consolidate command handler. Called by Commander with the topic argument,
 * variadic pages argument, and parsed options.
 */
export async function consolidateCommand(
  topic: string,
  pages: string[],
  options: { name?: string; prompt?: string; json?: boolean; model?: string },
): Promise<void> {
  // 1. Load config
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
  const consolidateOptions: ConsolidateOptions = {};
  if (options.name) consolidateOptions.name = options.name;
  if (options.prompt) consolidateOptions.promptName = options.prompt;
  if (options.model || config.model) consolidateOptions.model = options.model ?? config.model;

  try {
    const result = await consolidateTopic(topic, pages, config.vault_path, consolidateOptions);

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log('');
      console.log(pc.green(`Consolidated into: ${result.mergedPage}.md`));
      console.log(`Removed ${result.pagesRemoved.length} pages: ${result.pagesRemoved.join(', ')}`);
      console.log(`Rewrote ${result.linksRewritten} links across vault`);

      if (result.contentWarning) {
        console.log(pc.yellow('Warning: merged page is significantly shorter than sources -- review for content loss'));
      }

      if (result.brokenLinks > 0) {
        console.log(pc.yellow(`${result.brokenLinks} broken links remain (see warnings above)`));
      }

      console.log('');
      console.log(result.tokenSummary);
    }
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(`Consolidation failed: ${err.message}`));
    }
    process.exit(1);
  }
}
