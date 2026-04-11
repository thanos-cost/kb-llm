/**
 * `kb convert <topic>` command -- converts PDFs to structured markdown.
 *
 * This is now also done automatically by `kb compile`, but the standalone
 * command is useful when you want to convert without compiling (e.g., to
 * review the markdown before spending tokens on compilation).
 */

import path from 'node:path';
import pc from 'picocolors';

import { loadConfig } from '../lib/config.js';
import { resolveKbRoot } from '../lib/vault.js';
import { convertPdfsInDir } from '../lib/pdf-converter.js';

export async function convertCommand(
  topic: string,
  options: { model?: string; force?: boolean },
): Promise<void> {
  let config;
  try {
    config = await loadConfig();
  } catch (err) {
    if (err instanceof Error) {
      console.error(pc.red(err.message));
    }
    process.exit(1);
  }

  const kbRoot = resolveKbRoot(config.vault_path);
  const rawDir = path.join(kbRoot, topic, 'raw');

  console.log(`Looking for PDFs in ${topic}/raw/...`);
  const result = await convertPdfsInDir(rawDir, options);

  console.log('');
  console.log(pc.green(`Conversion complete: ${result.converted} converted, ${result.skipped} skipped`));

  if (result.converted > 0) {
    console.log(
      pc.dim('The compiler will now use the .md versions instead of PDFs.'),
    );
  }
}
