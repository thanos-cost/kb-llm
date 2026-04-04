/**
 * Token counter tests -- approximate token estimation and context limit warnings.
 *
 * The token counter uses a word-based heuristic (1.3 tokens per word) rather
 * than a real tokenizer. This is fast, has no dependencies, and is accurate
 * enough for context limit warnings where the exact count doesn't matter.
 */

import { describe, it, expect } from 'vitest';

import {
  estimateTokens,
  checkContextLimits,
  formatTokenSummary,
} from '../src/lib/token-counter.js';

describe('estimateTokens', () => {
  it('returns approximately 3 for "hello world" (2 words * 1.3, ceiled)', () => {
    const result = estimateTokens('hello world');
    expect(result).toBe(3); // Math.ceil(2 * 1.3) = 3
  });

  it('returns 0 for empty string', () => {
    const result = estimateTokens('');
    expect(result).toBe(0);
  });

  it('returns approximately 130 for a 100-word string', () => {
    const words = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');
    const result = estimateTokens(words);
    expect(result).toBe(130); // Math.ceil(100 * 1.3) = 130
  });
});

describe('checkContextLimits', () => {
  it('returns null when under both thresholds (50K tokens)', () => {
    const result = checkContextLimits(50000);
    expect(result).toBeNull();
  });

  it('returns warning containing "100K" when approaching default model limit (120K tokens)', () => {
    const result = checkContextLimits(120000);
    expect(result).not.toBeNull();
    expect(result).toContain('100K');
  });

  it('returns warning containing "300K" when exceeding 1M context model limit (350K tokens)', () => {
    const result = checkContextLimits(350000);
    expect(result).not.toBeNull();
    expect(result).toContain('300K');
  });
});

describe('formatTokenSummary', () => {
  it('returns multi-line string with all token categories', () => {
    const result = formatTokenSummary(10000, 2000, 500);

    expect(result).toContain('Raw sources:');
    expect(result).toContain('Wiki pages:');
    expect(result).toContain('Indexes:');
    expect(result).toContain('Total:');
    // Verify K formatting
    expect(result).toContain('10K');
    expect(result).toContain('2K');
    expect(result).toContain('1K'); // 500 rounds to 1K
    expect(result).toContain('13K'); // total = 10000 + 2000 + 500 = 12500, rounds to 13K
  });
});
