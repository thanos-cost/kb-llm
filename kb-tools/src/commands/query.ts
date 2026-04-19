/**
 * `kb query <topic> <question>` command -- queries the knowledge base on a topic.
 *
 * This is the "read" counterpart to `kb compile` and `kb ingest`. While those
 * commands write to the wiki, `kb query` reads from it to answer user questions
 * using the compression pyramid (index -> wiki -> raw drill-down).
 *
 * The --save flag files the answer back into raw/{topic}/reports/ so the
 * exploration compounds in future compilations.
 */

import { loadConfig } from '../lib/config.js';
import { queryTopic, fileQueryResult, type QueryOptions } from '../lib/querier.js';
import { resolveKbRoot } from '../lib/vault.js';
import pc from 'picocolors';

/**
 * The query command handler. Called by Commander with the topic argument,
 * question argument, and parsed options.
 *
 * @param topic - The topic name to query against
 * @param question - The user's question (use quotes on CLI)
 * @param options - CLI flags: --save, --prompt, --model, --json
 */
export async function queryCommand(
  topic: string,
  question: string,
  options: { save?: boolean; prompt?: string; model?: string; json?: boolean },
): Promise<void> {
  // 1. Load config (same pattern as compile.ts / ingest.ts)
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(err.message));
    process.exit(1);
  }

  // 2. Build options
  const queryOptions: QueryOptions = {};
  if (options.prompt) queryOptions.promptName = options.prompt;
  if (options.model || config.model) queryOptions.model = options.model ?? config.model;

  try {
    const result = await queryTopic(topic, question, config.vault_path, queryOptions);

    // 3. Handle --save flag
    if (options.save) {
      const kbRoot = resolveKbRoot(config.vault_path);
      const savedPath = await fileQueryResult(
        kbRoot,
        config.vault_path,
        topic,
        question,
        result.answer,
      );
      console.log(pc.green(`Query result saved to ${savedPath}`));
      console.log(pc.dim('(Stored in wiki/queries/ — open in Obsidian to review)'));
      console.log('');
    }

    // 4. Display result
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.answer);
      console.log('');
      console.log(pc.dim(result.tokenSummary));
    }
  } catch (err) {
    if (err instanceof Error) console.error(pc.red(`Query failed: ${err.message}`));
    process.exit(1);
  }
}
