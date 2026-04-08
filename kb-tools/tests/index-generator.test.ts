/**
 * Index generator tests -- master index creation from topic metadata.
 *
 * The master index is a markdown file with YAML frontmatter and a sorted
 * table of all compiled topics. It lives at kb/index/master-index.md and
 * is regenerated on every compilation.
 */

import { describe, it, expect } from 'vitest';
import matter from 'gray-matter';

import {
  generateMasterIndex,
  type TopicSummary,
} from '../src/lib/index-generator.js';

describe('generateMasterIndex', () => {
  it('returns header with "0 topics compiled" and empty table for empty input', () => {
    const result = generateMasterIndex([]);
    expect(result).toContain('# Master Index');
    expect(result).toContain('0 topics compiled');
  });

  it('returns a markdown table sorted alphabetically by topic name', () => {
    const topics: TopicSummary[] = [
      { name: 'Zeta Topic', conceptCount: 5, sourceCount: 3, noteCount: 0, lastCompiled: '2026-01-15', indexPath: 'wiki/zeta-topic/index' },
      { name: 'Alpha Topic', conceptCount: 2, sourceCount: 1, noteCount: 0, lastCompiled: '2026-01-10', indexPath: 'wiki/alpha-topic/index' },
    ];

    const result = generateMasterIndex(topics);

    // Alpha should appear before Zeta in the output
    const alphaPos = result.indexOf('Alpha Topic');
    const zetaPos = result.indexOf('Zeta Topic');
    expect(alphaPos).toBeLessThan(zetaPos);
    expect(result).toContain('2 topics compiled');
  });

  it('table rows contain wikilink, concept count, source count, and date', () => {
    const topics: TopicSummary[] = [
      { name: 'My Topic', conceptCount: 7, sourceCount: 4, noteCount: 0, lastCompiled: '2026-03-20', indexPath: 'wiki/my-topic/index' },
    ];

    const result = generateMasterIndex(topics);

    // Should have a wikilink to the topic index
    expect(result).toContain('[[wiki/my-topic/index|My Topic]]');
    // Should contain the counts and date in the table row
    expect(result).toContain('7');
    expect(result).toContain('4');
    expect(result).toContain('2026-03-20');
  });

  it('output starts with YAML frontmatter containing source: agent and compiled date', () => {
    const result = generateMasterIndex([]);
    const parsed = matter(result);

    expect(parsed.data.source).toBe('agent');
    expect(parsed.data.compiled).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('table header includes Notes column', () => {
    const result = generateMasterIndex([]);
    expect(result).toContain('| Topic | Concepts | Sources | Notes | Last Compiled |');
  });

  it('table row includes noteCount value', () => {
    const topics: TopicSummary[] = [
      { name: 'My Topic', conceptCount: 7, sourceCount: 4, noteCount: 3, lastCompiled: '2026-03-20', indexPath: 'index/my-topic-index' },
    ];
    const result = generateMasterIndex(topics);
    // The row should contain: | [[link|My Topic]] | 7 | 4 | 3 | 2026-03-20 |
    expect(result).toContain('| 3 |');
    // Verify the Notes column appears between Sources and Last Compiled
    const dataRow = result.split('\n').find(l => l.includes('My Topic'));
    expect(dataRow).toMatch(/\| 4 \| 3 \| 2026-03-20 \|/);
  });

  it('sorts topics alphabetically regardless of input order', () => {
    const topics: TopicSummary[] = [
      { name: 'Charlie', conceptCount: 1, sourceCount: 1, noteCount: 0, lastCompiled: '2026-01-01', indexPath: 'wiki/charlie/index' },
      { name: 'Alpha', conceptCount: 1, sourceCount: 1, noteCount: 0, lastCompiled: '2026-01-01', indexPath: 'wiki/alpha/index' },
      { name: 'Bravo', conceptCount: 1, sourceCount: 1, noteCount: 0, lastCompiled: '2026-01-01', indexPath: 'wiki/bravo/index' },
    ];

    const result = generateMasterIndex(topics);
    const lines = result.split('\n');

    // Find table rows (lines starting with |, excluding header and separator)
    const dataRows = lines.filter((l) => l.startsWith('|') && !l.includes('---') && !l.includes('Topic'));

    expect(dataRows[0]).toContain('Alpha');
    expect(dataRows[1]).toContain('Bravo');
    expect(dataRows[2]).toContain('Charlie');
  });
});
