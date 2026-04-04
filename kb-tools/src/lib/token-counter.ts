/**
 * Approximate token counting and context limit warnings.
 *
 * Uses a simple word-based heuristic (1.3 tokens per word) instead of a real
 * tokenizer. This avoids adding a heavy dependency for what is fundamentally
 * an estimate -- the exact token count varies by model anyway.
 *
 * The 1.3x multiplier is a commonly used approximation for English text with
 * modern tokenizers (GPT-4, Claude). It slightly overestimates, which is the
 * safe direction for context limit warnings.
 */

const TOKENS_PER_WORD = 1.3;
const DEFAULT_MODEL_LIMIT = 100_000;
const HIGH_CONTEXT_MODEL_LIMIT = 300_000;

/**
 * Estimate the number of tokens in a text string.
 *
 * Splits on whitespace, counts words, multiplies by 1.3, and rounds up.
 * Returns 0 for empty strings.
 *
 * @param text - The input text to estimate tokens for
 * @returns Approximate token count (always an integer)
 */
export function estimateTokens(text: string): number {
  if (text.length === 0) return 0;

  const words = text.split(/\s+/).filter((w) => w.length > 0);
  return Math.ceil(words.length * TOKENS_PER_WORD);
}

/**
 * Check if a token count exceeds known context limits and return a warning if so.
 *
 * Two thresholds are checked:
 * - 300K: exceeds the practical limit for 1M context models
 * - 100K: approaches the limit for default-context models (128K)
 *
 * Returns null if under both thresholds (no warning needed).
 *
 * @param totalTokens - The total estimated token count
 * @returns Warning string, or null if within limits
 */
export function checkContextLimits(totalTokens: number): string | null {
  const approxK = Math.round(totalTokens / 1000);

  if (totalTokens > HIGH_CONTEXT_MODEL_LIMIT) {
    return `~${approxK}K tokens exceeds 300K limit for 1M context models. Consider splitting into sub-topics.`;
  }

  if (totalTokens > DEFAULT_MODEL_LIMIT) {
    return `~${approxK}K tokens approaches 100K limit for default model. Consider using a higher-context model.`;
  }

  return null;
}

/**
 * Format a human-readable token summary with category breakdowns.
 *
 * Displays approximate K values for each category (raw sources, wiki pages,
 * indexes) plus the total. Useful for logging during compilation to give
 * the user a sense of scale.
 *
 * @param rawTokens - Estimated tokens in raw source files
 * @param wikiTokens - Estimated tokens in compiled wiki pages
 * @param indexTokens - Estimated tokens in index/metadata files
 * @returns Multi-line formatted string
 */
export function formatTokenSummary(
  rawTokens: number,
  wikiTokens: number,
  indexTokens: number,
): string {
  const total = rawTokens + wikiTokens + indexTokens;

  const toK = (n: number) => `${Math.round(n / 1000)}K`;

  return [
    'Token summary:',
    `  Raw sources: ~${toK(rawTokens)} tokens`,
    `  Wiki pages:  ~${toK(wikiTokens)} tokens`,
    `  Indexes:     ~${toK(indexTokens)} tokens`,
    `  Total:       ~${toK(total)} tokens`,
  ].join('\n');
}
