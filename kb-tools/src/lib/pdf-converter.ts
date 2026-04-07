/**
 * PDF-to-markdown conversion logic.
 *
 * Converts PDFs to structured markdown so that:
 * 1. The compilation prompt can produce #heading anchor links (clickable in Obsidian)
 * 2. The LLM gets clean, structured text instead of raw PDF extraction
 *
 * Used by both `kb compile` (automatic pre-step) and `kb convert` (standalone).
 * Original PDFs are never deleted — the compiler knows to prefer the .md when both exist.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import pc from 'picocolors';
import { PDFParse } from 'pdf-parse';

import { callClaudeRaw } from './llm.js';

export interface ConvertResult {
  converted: number;
  skipped: number;
}

/**
 * Convert all PDFs in a directory to structured markdown.
 *
 * Skips PDFs that already have a .md counterpart (idempotent).
 * Returns counts of how many were converted vs skipped.
 */
export async function convertPdfsInDir(
  rawDir: string,
  options?: { model?: string; force?: boolean },
): Promise<ConvertResult> {
  const allEntries = await fs.readdir(rawDir, { recursive: true });
  const pdfFiles = allEntries.filter(
    (entry) => typeof entry === 'string' && entry.endsWith('.pdf'),
  );

  if (pdfFiles.length === 0) {
    return { converted: 0, skipped: 0 };
  }

  let converted = 0;
  let skipped = 0;

  for (const pdfFile of pdfFiles) {
    const pdfPath = path.join(rawDir, pdfFile as string);
    const mdFilename = (pdfFile as string).replace(/\.pdf$/, '.md');
    const mdPath = path.join(rawDir, mdFilename);

    // Skip if .md already exists (unless --force)
    if (!options?.force) {
      try {
        await fs.access(mdPath);
        console.log(pc.dim(`  Skipping ${pdfFile} (markdown already exists)`));
        skipped++;
        continue;
      } catch {
        // .md doesn't exist, proceed with conversion
      }
    }

    console.log(`  Converting ${pdfFile}...`);

    // Step 1: Extract text from PDF
    let extractedText: string;
    try {
      const pdfBuffer = await fs.readFile(pdfPath);
      const pdf = new PDFParse({ data: new Uint8Array(pdfBuffer) });
      const textResult = await pdf.getText();
      extractedText = textResult.text;
      await pdf.destroy();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(pc.yellow(`  Failed to extract text from ${pdfFile}: ${msg}`));
      continue;
    }

    if (!extractedText.trim()) {
      console.log(pc.yellow(`  No text content found in ${pdfFile} (might be image-only)`));
      continue;
    }

    // Step 2: Send to Claude for structuring
    const fullPrompt =
      CONVERT_PROMPT +
      `\n\n## Source Filename\n\n${pdfFile}\n` +
      `\n## Extracted Text\n\n${extractedText}`;

    const systemPrompt =
      'You are a document structuring assistant converting the user\'s personal library materials into markdown format for their private knowledge base. ' +
      'This is a personal fair-use format conversion — the user owns these materials and is reorganizing them for private study, not redistributing them. ' +
      'Your ENTIRE response must be the structured markdown document. ' +
      'Start immediately with the content. Do NOT add any introduction, commentary, or meta-text. ' +
      'ONLY output the structured markdown document.';

    try {
      const structured = await callClaudeRaw(fullPrompt, options?.model, systemPrompt);

      // Check if the LLM refused (copyright, content policy, etc.)
      // Refusals are typically short and contain telltale phrases.
      const looksLikeRefusal =
        structured.length < 500 &&
        /can't|cannot|sorry|unable|copyright|not able|I'm not|won't/i.test(structured);

      if (looksLikeRefusal) {
        console.log(pc.yellow(`  LLM declined to convert ${pdfFile} — using raw text extraction instead`));
        const fallbackMd = formatRawExtraction(pdfFile as string, extractedText);
        await fs.writeFile(mdPath, fallbackMd, 'utf8');
        converted++;
        console.log(pc.green(`  Saved ${mdFilename} (raw extraction)`));
      } else {
        await fs.writeFile(mdPath, structured, 'utf8');
        converted++;
        console.log(pc.green(`  Saved ${mdFilename}`));
      }
    } catch (err) {
      // LLM call failed entirely — fall back to raw extraction
      const msg = err instanceof Error ? err.message : String(err);
      console.log(pc.yellow(`  LLM conversion failed (${msg}) — using raw text extraction`));
      const fallbackMd = formatRawExtraction(pdfFile as string, extractedText);
      await fs.writeFile(mdPath, fallbackMd, 'utf8');
      converted++;
      console.log(pc.green(`  Saved ${mdFilename} (raw extraction)`));
    }
  }

  return { converted, skipped };
}

/** Built-in conversion prompt. */
const CONVERT_PROMPT = `# Convert PDF to Structured Markdown

You are converting raw text extracted from a PDF into a well-structured markdown document.

## Goals

1. **Preserve ALL content** -- do not summarize, skip, or paraphrase. Every piece of information from the source must appear in the output.
2. **Add proper markdown structure** -- identify chapters, sections, subsections and add appropriate heading levels (# ## ### ####).
3. **Clean up extraction artifacts** -- fix broken lines, merge split paragraphs, fix garbled characters where the intent is clear.
4. **Preserve tables and lists** -- convert to proper markdown table/list syntax.
5. **Preserve formulas** -- use LaTeX notation ($...$) where formulas appear.

## Rules

- Start the document with a level-1 heading (# Title) matching the document's actual title
- Use heading levels that reflect the document's real structure (chapters = ##, sections = ###, etc.)
- Do NOT add content that wasn't in the original
- Do NOT add commentary, opinions, or notes
- Keep all citations, references, and footnotes
- If the document has numbered sections (1.1, 1.2, etc.), preserve the numbering in headings`;

/**
 * Format raw PDF-extracted text as basic markdown.
 *
 * Used as a fallback when the LLM refuses to convert (e.g., copyright).
 * Applies simple heuristics to detect headings: lines in ALL CAPS,
 * lines that look like "Chapter X" or numbered sections, and short
 * standalone lines followed by longer paragraphs.
 */
function formatRawExtraction(filename: string, text: string): string {
  const title = filename
    .replace(/\.pdf$/i, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const lines = text.split('\n');
  const formatted: string[] = [`# ${title}`, '', '> *Auto-extracted from PDF. Headings are approximate.*', ''];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      formatted.push('');
      continue;
    }

    // Detect likely headings:
    // - ALL CAPS lines (3+ words, under 100 chars)
    // - Lines starting with "Chapter", "Section", or numbered like "1.2"
    const isAllCaps = trimmed.length < 100 && trimmed.length > 5 &&
      trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
    const isChapterHeading = /^(chapter|section|part)\s+\d/i.test(trimmed);
    const isNumberedHeading = /^\d+(\.\d+)*\s+[A-Z]/.test(trimmed) && trimmed.length < 100;

    if (isChapterHeading) {
      formatted.push(`## ${trimmed}`);
    } else if (isAllCaps) {
      formatted.push(`### ${trimmed}`);
    } else if (isNumberedHeading) {
      formatted.push(`### ${trimmed}`);
    } else {
      formatted.push(trimmed);
    }
  }

  return formatted.join('\n');
}
