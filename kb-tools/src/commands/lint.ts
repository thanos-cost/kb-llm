/**
 * `kb lint <topic>` command -- audits a topic for quality issues.
 *
 * This is the quality assurance counterpart to `kb compile` and `kb ingest`.
 * While those commands build the wiki, `kb lint` checks its health through
 * a hybrid of deterministic checks (staleness, orphans) and LLM-powered
 * semantic analysis (gaps, contradictions, suggestions, schema review).
 *
 * The report is displayed in the terminal and saved to reports/{topic}-lint.md
 * for persistent review in Obsidian.
 */

import { loadConfig } from '../lib/config.js';
import { lintTopic, type LintOptions } from '../lib/linter.js';
import pc from 'picocolors';

/**
 * The lint command handler. Called by Commander with the topic argument
 * and parsed options.
 *
 * @param topic - The topic name to audit
 * @param options - CLI flags: --prompt, --model, --json
 */
export async function lintCommand(
  topic: string,
  options: { prompt?: string; model?: string; json?: boolean },
): Promise<void> {
  // 1. Load config (same pattern as query.ts / compile.ts)
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(err.message));
    process.exit(1);
  }

  // 2. Build options
  const lintOptions: LintOptions = {};
  if (options.prompt) lintOptions.promptName = options.prompt;
  if (options.model || config.model) lintOptions.model = options.model ?? config.model;

  try {
    const result = await lintTopic(topic, config.vault_path, lintOptions);

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      // Display the full report
      console.log(result.report);
      console.log('');
      console.log(pc.dim(`Report saved to ${result.reportPath}`));
      console.log(pc.dim(result.tokenSummary));

      // Summary line
      const issues: string[] = [];
      if (result.staleCount > 0) issues.push(`${result.staleCount} stale source(s)`);
      if (result.orphanCount > 0) issues.push(`${result.orphanCount} orphan page(s)`);
      if (issues.length > 0) {
        console.log('');
        console.log(pc.yellow(`Found: ${issues.join(', ')}`));
      } else {
        console.log('');
        console.log(pc.green('No structural issues found (see LLM analysis above for semantic findings)'));
      }
    }
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(`Lint failed: ${err.message}`));
    process.exit(1);
  }
}
