/**
 * Activity log module -- append-only log.md management.
 *
 * Provides the temporal record of all kb operations (compile and ingest).
 * Each operation appends a structured markdown entry to kb/log.md.
 *
 * Design decisions:
 * - Uses fs.appendFile (NOT read-modify-write) for append-only semantics
 * - Creates log.md with header on first use via fs.access check
 * - Timestamp format: YYYY-MM-DD HH:MM (human-readable, sortable)
 * - Source field is optional -- only included for ingest operations
 *
 * Entry format (from CONTEXT.md decision):
 *   - **2026-04-08 14:30** | `ingest` | topic: physics | source: neutron-paper.md
 *     Updated: nuclear-fission.md, created: neutron-cross-sections.md
 */

import fs from 'node:fs/promises';
import path from 'node:path';

export interface LogEntry {
  operation: 'ingest' | 'compile' | 'query' | 'lint' | 'consolidate';
  topic: string;
  source?: string;    // only for ingest (the file being ingested)
  question?: string;  // only for query (the question asked)
  summary: string;    // LLM-generated or deterministic summary
}

export async function appendLogEntry(kbRoot: string, entry: LogEntry): Promise<void> {
  const logPath = path.join(kbRoot, 'log.md');
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 16);

  // Create log.md with header on first use
  try {
    await fs.access(logPath);
  } catch {
    await fs.writeFile(logPath, '# Activity Log\n\n');
  }

  const sourceField = entry.source ? ` | source: ${entry.source}` : '';
  const questionField = entry.question ? ` | question: "${entry.question}"` : '';
  const line = `- **${timestamp}** | \`${entry.operation}\` | topic: ${entry.topic}${sourceField}${questionField}\n  ${entry.summary}\n`;

  await fs.appendFile(logPath, line);
}
