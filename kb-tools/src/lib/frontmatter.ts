/**
 * Frontmatter parse/validate/stringify helpers.
 *
 * Uses gray-matter for YAML parsing and Zod for schema validation.
 * This two-step approach ensures that frontmatter is both syntactically
 * valid YAML and semantically correct per our schema contract.
 */

import matter from 'gray-matter';
import { z } from 'zod';
import { FrontmatterSchema, type Frontmatter } from '../types/index.js';

// --- Result types ---

interface ParseSuccess {
  success: true;
  data: Frontmatter;
  content: string;
}

interface ParseError {
  success: false;
  error: z.ZodError;
  content: string;
}

type ParseResult = ParseSuccess | ParseError;

interface ValidateSuccess {
  valid: true;
  data: Frontmatter;
}

interface ValidateError {
  valid: false;
  errors: Array<{ field: string; message: string }>;
}

type ValidateResult = ValidateSuccess | ValidateError;

// --- Functions ---

/**
 * Parse a markdown string with YAML frontmatter and validate against the schema.
 *
 * Returns the validated frontmatter data and the markdown content body.
 * If validation fails, returns the error details along with the content
 * (so the caller can still access the markdown body even if metadata is bad).
 */
export function parseFrontmatter(markdown: string): ParseResult {
  const { data, content } = matter(markdown);
  const result = FrontmatterSchema.safeParse(data);

  if (!result.success) {
    return {
      success: false,
      error: result.error,
      content,
    };
  }

  return {
    success: true,
    data: result.data,
    content,
  };
}

/**
 * Validate an already-parsed frontmatter data object against the schema.
 *
 * Use this when you have the data object but not the full markdown string
 * (e.g., after manual construction before writing).
 */
export function validateFrontmatter(data: unknown): ValidateResult {
  const result = FrontmatterSchema.safeParse(data);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return { valid: false, errors };
  }

  return { valid: true, data: result.data };
}

/**
 * Produce a markdown string with YAML frontmatter header.
 *
 * gray-matter.stringify handles YAML serialization including proper quoting
 * of special characters (important for wikilinks like [[raw/topic/book]]).
 */
export function stringifyFrontmatter(frontmatter: Frontmatter, content: string): string {
  return matter.stringify(content, frontmatter);
}
