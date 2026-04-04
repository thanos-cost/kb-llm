/**
 * Prompt template loader.
 *
 * Loads compilation prompt templates from the kb/prompts/ directory by name.
 * Prompt templates are markdown files containing instructions for the LLM
 * during the compilation step (e.g., "reference.md", "learning.md").
 *
 * Provides a clear error message when a template is missing, guiding the
 * user to either run `kb init` or create the file manually.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Load a prompt template by name from the kb/prompts/ directory.
 *
 * Constructs the path as `{kbRoot}/prompts/{promptName}.md` and reads it.
 * If the file doesn't exist, throws an error with a helpful message.
 *
 * @param kbRoot - Path to the kb/ root directory
 * @param promptName - Name of the prompt template (without .md extension)
 * @returns The prompt template content as a string
 * @throws Error if the prompt file is not found
 */
export async function loadPrompt(kbRoot: string, promptName: string): Promise<string> {
  const promptPath = path.join(kbRoot, 'prompts', promptName + '.md');

  try {
    return await fs.readFile(promptPath, 'utf8');
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      throw new Error(
        `Prompt template not found: ${promptPath}. Run \`kb init\` to recreate default prompts, or create the file manually.`,
      );
    }
    throw err;
  }
}
