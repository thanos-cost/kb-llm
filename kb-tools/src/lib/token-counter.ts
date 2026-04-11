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
const ONE_MILLION_CONTEXT_LIMIT = 800_000;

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
 * Thresholds depend on the model being used:
 * - 1M context models (e.g. claude-opus-4-6[1m]): warn at 800K
 * - High-context models (300K+): warn at 300K
 * - Default models (128K): warn at 100K
 *
 * Returns null if under the applicable threshold (no warning needed).
 *
 * @param totalTokens - The total estimated token count
 * @param model - Optional model identifier to determine context limit
 * @returns Warning string, or null if within limits
 */
export function checkContextLimits(totalTokens: number, model?: string): string | null {
  const approxK = Math.round(totalTokens / 1000);

  // Determine which context tier this model falls into.
  // Any model string containing "1m" or "1M" (e.g. "opus[1m]", "claude-opus-4-6[1m]")
  // gets the 1M tier. If a model is specified at all, assume at least high-context.
  // Only fall back to the conservative default limit when no model is configured.
  const is1MModel = model ? /1m/i.test(model) : false;
  const hasModelConfigured = !!model;

  if (is1MModel) {
    if (totalTokens > ONE_MILLION_CONTEXT_LIMIT) {
      return `~${approxK}K tokens approaches the practical limit for 1M context. Consider splitting into sub-topics.`;
    }
    return null;
  }

  if (hasModelConfigured) {
    if (totalTokens > HIGH_CONTEXT_MODEL_LIMIT) {
      return `~${approxK}K tokens approaches the context limit. Consider using a 1M context model or splitting into sub-topics.`;
    }
    return null;
  }

  if (totalTokens > DEFAULT_MODEL_LIMIT) {
    return `~${approxK}K tokens approaches the context limit. Consider setting a model in .kbrc.json or using --model.`;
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
