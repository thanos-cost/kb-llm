/**
 * Wikilink extraction and validation.
 *
 * Obsidian uses [[wikilinks]] for internal navigation. This module extracts
 * them from markdown content and validates that each target actually exists
 * in the knowledge base file set.
 *
 * Supported wikilink forms:
 *   [[name]]                 -- bare link
 *   [[path/name]]            -- path link
 *   [[name|Display Text]]    -- display text alias
 *   [[name#heading]]         -- heading anchor
 *   [[path/name#heading|d]]  -- all parts combined
 *
 * The extraction regex is non-greedy to handle multiple links on one line.
 */

/**
 * A parsed wikilink with its components.
 *
 * - raw: the original matched text including brackets, e.g. "[[concept#heading|display]]"
 * - target: the file path portion, e.g. "concept" or "path/name"
 * - display: optional display text after the pipe, e.g. "Display Text"
 * - heading: optional heading anchor after the hash, e.g. "heading"
 */
export interface WikiLink {
  raw: string;
  target: string;
  display?: string;
  heading?: string;
}

/**
 * Result of validating a set of wikilinks against known files.
 *
 * - validLinks: links whose targets were found in the file set
 * - brokenLinks: links whose targets were NOT found, each annotated with a reason
 */
export interface LinkValidationResult {
  validLinks: WikiLink[];
  brokenLinks: Array<WikiLink & { reason: string }>;
}

/**
 * Extract all [[wikilinks]] from markdown content.
 *
 * Parses each match into its component parts (target, heading, display).
 * The order of parsing matters: split on | first (display text), then on # (heading).
 */
export function extractWikilinks(content: string): WikiLink[] {
  const regex = /\[\[([^\]]+?)\]\]/g;
  const links: WikiLink[] = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const inner = match[1];
    const raw = match[0];

    // Split on pipe first -- everything after | is display text
    let targetAndHeading: string;
    let display: string | undefined;

    const pipeIndex = inner.indexOf('|');
    if (pipeIndex !== -1) {
      targetAndHeading = inner.slice(0, pipeIndex);
      display = inner.slice(pipeIndex + 1);
    } else {
      targetAndHeading = inner;
    }

    // Split on hash -- everything after # is heading anchor
    let target: string;
    let heading: string | undefined;

    const hashIndex = targetAndHeading.indexOf('#');
    if (hashIndex !== -1) {
      target = targetAndHeading.slice(0, hashIndex);
      heading = targetAndHeading.slice(hashIndex + 1);
    } else {
      target = targetAndHeading;
    }

    links.push({ raw, target, ...(display !== undefined && { display }), ...(heading !== undefined && { heading }) });
  }

  return links;
}

/**
 * Validate wikilinks against a set of known files.
 *
 * For each link, checks if the target (with or without .md extension) exists
 * in the provided file set. This handles the common case where the file set
 * stores paths without .md extension but links may include it.
 *
 * @param links - Wikilinks to validate
 * @param existingFiles - Set of known file paths (without .md extension)
 * @param kbRoot - Path to the kb/ root directory (for future path resolution)
 */
export function validateLinks(
  links: WikiLink[],
  existingFiles: Set<string>,
  kbRoot: string,
): LinkValidationResult {
  const validLinks: WikiLink[] = [];
  const brokenLinks: Array<WikiLink & { reason: string }> = [];

  for (const link of links) {
    // Normalize: strip .md suffix if present for comparison
    const targetNormalized = link.target.endsWith('.md')
      ? link.target.slice(0, -3)
      : link.target;

    if (existingFiles.has(targetNormalized) || existingFiles.has(link.target)) {
      validLinks.push(link);
    } else {
      brokenLinks.push({ ...link, reason: 'File not found' });
    }
  }

  return { validLinks, brokenLinks };
}
