/**
 * Master index generator.
 *
 * Produces a deterministic markdown file with YAML frontmatter and a sorted
 * table of all compiled topics. This file lives at kb/index/master-index.md
 * and is regenerated on every compilation run.
 *
 * The index gives the user a single entry point to browse all compiled knowledge,
 * with wikilinks to each topic's index page and metadata about coverage.
 */

import matter from 'gray-matter';

/**
 * Summary of a single topic for index generation.
 *
 * These are gathered from the frontmatter of compiled wiki pages and passed
 * to generateMasterIndex to produce the master index file.
 */
export interface TopicSummary {
  name: string;
  conceptCount: number;
  sourceCount: number;
  noteCount: number;
  lastCompiled: string;
  indexPath: string;
}

/**
 * Generate the master index markdown file from topic summaries.
 *
 * The output includes:
 * - YAML frontmatter with source: agent and today's compile date
 * - A heading and topic count
 * - A markdown table sorted alphabetically by topic name
 * - Each row links to the topic's index page via wikilink
 *
 * @param topics - Array of topic summaries to include in the index
 * @returns Complete markdown string with frontmatter, ready to write to disk
 */
export function generateMasterIndex(topics: TopicSummary[]): string {
  const today = new Date().toISOString().slice(0, 10);

  const frontmatter = {
    source: 'agent' as const,
    compiled: today,
  };

  // Sort topics alphabetically by name (case-insensitive for consistency)
  const sorted = [...topics].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );

  // Build the markdown body
  const lines: string[] = [];
  lines.push('# Master Index');
  lines.push('');
  lines.push(`*${sorted.length} topics compiled*`);
  lines.push('');

  // Table header
  lines.push('| Topic | Concepts | Sources | Notes | Last Compiled |');
  lines.push('| --- | --- | --- | --- | --- |');

  // Table rows -- each topic gets a wikilink to its index page
  for (const topic of sorted) {
    const link = `[[${topic.indexPath}|${topic.name}]]`;
    lines.push(`| ${link} | ${topic.conceptCount} | ${topic.sourceCount} | ${topic.noteCount} | ${topic.lastCompiled} |`);
  }

  const body = lines.join('\n');

  // Use gray-matter stringify for consistent YAML frontmatter serialization
  return matter.stringify(body, frontmatter);
}
