/**
 * `kb compile <topic>` command -- compiles raw sources into wiki pages.
 *
 * This is the main user-facing command that triggers the full compilation
 * pipeline. It loads the project config, calls the compiler orchestrator,
 * and displays results (page count, token summary, broken link warnings).
 *
 * Think of this as the "build" command -- like `npm run build` compiles
 * TypeScript into JavaScript, `kb compile` compiles raw notes into
 * structured, interlinked wiki pages.
 */

import { loadConfig } from '../lib/config.js';
import { compileTopic, type CompileOptions } from '../lib/compiler.js';
import { appendLogEntry } from '../lib/activity-log.js';
import { resolveKbRoot } from '../lib/vault.js';
import pc from 'picocolors';

/**
 * The compile command handler. Called by Commander with the topic argument
 * and parsed options.
 *
 * @param topic - The topic name (maps to raw/{topic}/ in the vault)
 * @param options - CLI flags: --prompt to override template, --json for machine output
 */
export async function compileCommand(
  topic: string,
  options: { prompt?: string; json?: boolean; model?: string },
): Promise<void> {
  // Load config to find the vault path
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(err.message));
    }
    process.exit(1);
  }

  // Build compile options from CLI flags
  const compileOptions: CompileOptions = {};
  if (options.prompt) {
    compileOptions.promptName = options.prompt;
  }
  if (options.model || config.model) {
    compileOptions.model = options.model ?? config.model;
  }

  try {
    const result = await compileTopic(topic, config.vault_path, compileOptions);

    // Append activity log entry (per CONTEXT.md: ALL operations logged)
    const kbRoot = resolveKbRoot(config.vault_path);
    await appendLogEntry(kbRoot, {
      operation: 'compile',
      topic,
      summary: `Compiled ${result.pagesWritten} pages`,
    });

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log('');
      console.log(pc.green('Compilation complete'));
      console.log(`${result.pagesWritten} wiki pages written`);
      console.log(result.tokenSummary);

      if (result.brokenLinks > 0) {
        console.log(
          pc.yellow(`${result.brokenLinks} broken links remain (see warnings above)`),
        );
      }
    }
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(`Compilation failed: ${err.message}`));
    }
    process.exit(1);
  }
}
