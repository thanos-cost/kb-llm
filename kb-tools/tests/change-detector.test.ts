/**
 * Unit tests for the change-detector module.
 *
 * Tests prove:
 * - computeChangePercent returns accurate line-based diff percentages
 * - detectChanges distinguishes new pages from updated pages
 * - HEAVY_CHANGE_THRESHOLD is exported as 30 for the >30% guardrail
 *
 * Uses the diff library (installed in Task 1) for line-level comparison.
 */

import { describe, test, expect } from 'vitest';

import {
  computeChangePercent,
  detectChanges,
  HEAVY_CHANGE_THRESHOLD,
} from '../src/lib/change-detector.js';

describe('computeChangePercent', () => {
  test('returns 0 for identical content', () => {
    const content = 'line one\nline two\nline three\n';
    expect(computeChangePercent(content, content)).toBe(0);
  });

  test('returns 100 for completely different content', () => {
    const oldContent = 'alpha\nbeta\ngamma\n';
    const newContent = 'one\ntwo\nthree\n';
    expect(computeChangePercent(oldContent, newContent)).toBe(100);
  });

  test('returns value between 0-100 for partially changed content', () => {
    // 10 lines, then add 3 new lines at the end
    const oldContent = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n');
    const newContent = oldContent + '\nnew line a\nnew line b\nnew line c';

    const percent = computeChangePercent(oldContent, newContent);
    expect(percent).toBeGreaterThan(0);
    expect(percent).toBeLessThan(100);
  });

  test('returns 0 when both strings are empty', () => {
    expect(computeChangePercent('', '')).toBe(0);
  });
});

describe('detectChanges', () => {
  test('identifies new pages when filename not in old pages map', () => {
    const oldPages = new Map<string, string>();
    const newPages = [
      { filename: 'brand-new-concept', content: 'Some new content' },
    ];
    const changelogEntries = new Map([
      ['brand-new-concept', 'New page covering quantum tunneling'],
    ]);

    const changes = detectChanges(oldPages, newPages, changelogEntries);

    expect(changes).toHaveLength(1);
    expect(changes[0].isNew).toBe(true);
    expect(changes[0].changePercent).toBe(100);
    expect(changes[0].filename).toBe('brand-new-concept');
    expect(changes[0].changelog).toBe('New page covering quantum tunneling');
  });

  test('computes correct changePercent for existing pages and includes changelog', () => {
    const oldPages = new Map([
      ['nuclear-fission', 'line 1\nline 2\nline 3\nline 4\nline 5'],
    ]);
    const newPages = [
      { filename: 'nuclear-fission', content: 'line 1\nline 2\nline 3\nline 4\nline 5\nnew line 6' },
    ];
    const changelogEntries = new Map([
      ['nuclear-fission', 'Added neutron energy spectrum section'],
    ]);

    const changes = detectChanges(oldPages, newPages, changelogEntries);

    expect(changes).toHaveLength(1);
    expect(changes[0].isNew).toBe(false);
    expect(changes[0].changePercent).toBeGreaterThan(0);
    expect(changes[0].changePercent).toBeLessThan(100);
    expect(changes[0].changelog).toBe('Added neutron energy spectrum section');
  });

  test('marks pages with >30% change exceeding heavy-rewrite threshold', () => {
    // Create content where most lines change (>30%)
    const oldPages = new Map([
      ['nuclear-fission', 'old line 1\nold line 2\nold line 3\nold line 4'],
    ]);
    const newPages = [
      { filename: 'nuclear-fission', content: 'new line A\nnew line B\nnew line C\nold line 4' },
    ];
    const changelogEntries = new Map<string, string>();

    const changes = detectChanges(oldPages, newPages, changelogEntries);

    expect(changes).toHaveLength(1);
    expect(changes[0].changePercent).toBeGreaterThan(HEAVY_CHANGE_THRESHOLD);
    // Verify the threshold constant itself
    expect(HEAVY_CHANGE_THRESHOLD).toBe(30);
  });
});
