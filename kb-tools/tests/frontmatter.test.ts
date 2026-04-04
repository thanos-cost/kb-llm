import { describe, it, expect } from 'vitest';
import { FrontmatterSchema } from '../src/types/index.js';
import { parseFrontmatter, validateFrontmatter, stringifyFrontmatter } from '../src/lib/frontmatter.js';

/**
 * Tests for Zod frontmatter schema validation and helper functions.
 *
 * The frontmatter schema enforces a strict contract: every agent-generated
 * wiki page must have source, view, compiled date, raw_sources, and concepts.
 * This prevents "schema drift" where different compilation runs produce
 * inconsistent metadata.
 */

const validFrontmatter = {
  source: 'agent' as const,
  view: 'reference' as const,
  compiled: '2026-04-04',
  raw_sources: ['[[raw/topic/books/book-a]]'],
  concepts: ['concept-x', 'concept-y'],
};

describe('FrontmatterSchema validation', () => {
  it('accepts valid frontmatter with all required fields', () => {
    const result = FrontmatterSchema.safeParse(validFrontmatter);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('agent');
      expect(result.data.view).toBe('reference');
      expect(result.data.compiled).toBe('2026-04-04');
      expect(result.data.raw_sources).toEqual(['[[raw/topic/books/book-a]]']);
      expect(result.data.concepts).toEqual(['concept-x', 'concept-y']);
    }
  });

  it('rejects frontmatter missing the source field', () => {
    const { source, ...noSource } = validFrontmatter;
    const result = FrontmatterSchema.safeParse(noSource);
    expect(result.success).toBe(false);
  });

  it('rejects invalid view value (not "reference" or "learning")', () => {
    const result = FrontmatterSchema.safeParse({
      ...validFrontmatter,
      view: 'summary',
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty raw_sources array (min 1 required)', () => {
    const result = FrontmatterSchema.safeParse({
      ...validFrontmatter,
      raw_sources: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty concepts array (min 1 required)', () => {
    const result = FrontmatterSchema.safeParse({
      ...validFrontmatter,
      concepts: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid compiled date format (must be YYYY-MM-DD)', () => {
    const result = FrontmatterSchema.safeParse({
      ...validFrontmatter,
      compiled: 'April 4, 2026',
    });
    expect(result.success).toBe(false);
  });
});

describe('parseFrontmatter', () => {
  it('extracts data and content from a markdown string with valid frontmatter', () => {
    const markdown = `---
source: agent
view: reference
compiled: "2026-04-04"
raw_sources:
  - "[[raw/topic/books/book-a]]"
concepts:
  - concept-x
---
# My Wiki Page

Some content here.`;

    const result = parseFrontmatter(markdown);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.source).toBe('agent');
      expect(result.data.view).toBe('reference');
      expect(result.content).toContain('# My Wiki Page');
    }
  });

  it('returns error for markdown with invalid frontmatter', () => {
    const markdown = `---
source: human
view: invalid
---
# Content`;

    const result = parseFrontmatter(markdown);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBeDefined();
      expect(result.content).toContain('# Content');
    }
  });
});

describe('stringifyFrontmatter', () => {
  it('produces valid markdown string with YAML header', () => {
    const content = '# My Wiki Page\n\nSome content here.';
    const output = stringifyFrontmatter(validFrontmatter, content);

    // Should start with YAML front matter delimiters
    expect(output).toMatch(/^---\n/);
    expect(output).toContain('source: agent');
    expect(output).toContain('view: reference');
    expect(output).toContain('# My Wiki Page');
  });
});

describe('validateFrontmatter', () => {
  it('returns valid result for correct data', () => {
    const result = validateFrontmatter(validFrontmatter);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.source).toBe('agent');
    }
  });

  it('returns invalid result with error details for bad data', () => {
    const result = validateFrontmatter({ source: 'human' });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors).toBeDefined();
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toHaveProperty('field');
      expect(result.errors[0]).toHaveProperty('message');
    }
  });
});
