/**
 * Link validator tests -- wikilink extraction and validation.
 *
 * Tests cover all wikilink forms used in Obsidian:
 * - [[name]] -- bare link
 * - [[path/name]] -- path link
 * - [[name|Display Text]] -- display text alias
 * - [[name#heading]] -- heading anchor
 * - [[path/name#heading|display]] -- all parts combined
 *
 * Validation checks each link target against a known set of files.
 */

import { describe, it, expect } from 'vitest';

import {
  extractWikilinks,
  validateLinks,
  type WikiLink,
  type LinkValidationResult,
} from '../src/lib/link-validator.js';

describe('extractWikilinks', () => {
  it('extracts two bare wikilinks from a sentence', () => {
    const links = extractWikilinks('See [[concept-a]] and [[concept-b]]');
    expect(links).toHaveLength(2);
    expect(links[0].target).toBe('concept-a');
    expect(links[1].target).toBe('concept-b');
  });

  it('extracts a path-style wikilink', () => {
    const links = extractWikilinks('Link [[wiki/topic/reference/page]]');
    expect(links).toHaveLength(1);
    expect(links[0].target).toBe('wiki/topic/reference/page');
  });

  it('extracts display text from pipe-separated wikilink', () => {
    const links = extractWikilinks('See [[concept|Display Text]]');
    expect(links).toHaveLength(1);
    expect(links[0].target).toBe('concept');
    expect(links[0].display).toBe('Display Text');
  });

  it('extracts heading anchor from hash-separated wikilink', () => {
    const links = extractWikilinks('See [[concept#heading]]');
    expect(links).toHaveLength(1);
    expect(links[0].target).toBe('concept');
    expect(links[0].heading).toBe('heading');
  });

  it('parses all three parts: path, heading, and display', () => {
    const links = extractWikilinks('See [[path/name#heading|display]]');
    expect(links).toHaveLength(1);
    expect(links[0].target).toBe('path/name');
    expect(links[0].heading).toBe('heading');
    expect(links[0].display).toBe('display');
  });

  it('returns empty array when no links present', () => {
    const links = extractWikilinks('No links here');
    expect(links).toHaveLength(0);
  });

  it('extracts multiple links from a single line', () => {
    const links = extractWikilinks('See [[a]], [[b]], and [[c]] here');
    expect(links).toHaveLength(3);
    expect(links.map((l) => l.target)).toEqual(['a', 'b', 'c']);
  });
});

describe('validateLinks', () => {
  const kbRoot = '/vault/kb';

  it('returns all valid when all targets exist in file set', () => {
    const links: WikiLink[] = [
      { raw: '[[concept-a]]', target: 'concept-a' },
      { raw: '[[concept-b]]', target: 'concept-b' },
    ];
    const existingFiles = new Set(['concept-a', 'concept-b']);

    const result = validateLinks(links, existingFiles, kbRoot);
    expect(result.validLinks).toHaveLength(2);
    expect(result.brokenLinks).toHaveLength(0);
  });

  it('returns broken links with "File not found" reason when targets missing', () => {
    const links: WikiLink[] = [
      { raw: '[[exists]]', target: 'exists' },
      { raw: '[[missing]]', target: 'missing' },
    ];
    const existingFiles = new Set(['exists']);

    const result = validateLinks(links, existingFiles, kbRoot);
    expect(result.validLinks).toHaveLength(1);
    expect(result.brokenLinks).toHaveLength(1);
    expect(result.brokenLinks[0].target).toBe('missing');
    expect(result.brokenLinks[0].reason).toBe('File not found');
  });

  it('resolves targets with .md extension against set without .md', () => {
    const links: WikiLink[] = [
      { raw: '[[concept.md]]', target: 'concept.md' },
    ];
    const existingFiles = new Set(['concept']);

    const result = validateLinks(links, existingFiles, kbRoot);
    expect(result.validLinks).toHaveLength(1);
    expect(result.brokenLinks).toHaveLength(0);
  });

  it('validates cross-topic link paths correctly', () => {
    const links: WikiLink[] = [
      { raw: '[[wiki/other-topic/reference/concept]]', target: 'wiki/other-topic/reference/concept' },
    ];
    const existingFiles = new Set(['wiki/other-topic/reference/concept']);

    const result = validateLinks(links, existingFiles, kbRoot);
    expect(result.validLinks).toHaveLength(1);
    expect(result.brokenLinks).toHaveLength(0);
  });
});
