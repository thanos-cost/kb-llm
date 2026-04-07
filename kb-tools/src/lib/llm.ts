/**
 * Claude CLI subprocess wrapper.
 *
 * Invokes `claude -p` as a child process with JSON output and optional
 * structured output via --json-schema. This is how the compilation pipeline
 * talks to the LLM -- no API keys needed, it uses the user's existing
 * Claude Code subscription.
 *
 * The wrapper handles:
 * - Building the correct CLI arguments
 * - Piping the prompt via stdin (avoids shell escaping issues with large prompts)
 * - Collecting stdout (JSON response) and stderr (error output)
 * - Parsing and validating the structured JSON response
 * - Clear error messages for common failure modes (not installed, auth issues, etc.)
 */

import { spawn } from 'node:child_process';
import type { z } from 'zod';

/**
 * Build a clean environment for the claude subprocess.
 * Strips the CLAUDECODE variable so it doesn't reject the call
 * as a "nested session" when run from inside Claude Code.
 */
function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  return env;
}

/**
 * The JSON structure returned by `claude -p --output-format json`.
 *
 * - result: The text response from Claude (when --json-schema is used, this
 *   contains the JSON string conforming to the schema)
 * - cost_usd: How much the call cost
 * - is_error: Whether Claude itself reported an error
 * - duration_ms: Total wall-clock time of the call
 * - duration_api_ms: Time spent in the API specifically
 */
export interface ClaudeResult {
  result: string;
  cost_usd: number;
  is_error: boolean;
  duration_ms: number;
  duration_api_ms: number;
}

/**
 * Invoke `claude -p` as a subprocess and return the parsed JSON response.
 *
 * The prompt is written to stdin (not as a CLI argument) because compile
 * prompts can be very large -- tens of thousands of characters with all
 * the raw source content included.
 *
 * @param prompt - The full prompt text to send to Claude
 * @param jsonSchema - Optional JSON Schema object for structured output
 * @returns The parsed ClaudeResult from stdout
 * @throws Error if claude is not installed, exits non-zero, returns an error, or output can't be parsed
 */
export async function callClaude(
  prompt: string,
  jsonSchema?: object,
  model?: string,
  systemPrompt?: string,
): Promise<ClaudeResult> {
  const args = ['-p', '--output-format', 'json'];

  if (model) {
    args.push('--model', model);
  }

  if (systemPrompt) {
    args.push('--system-prompt', systemPrompt);
  }

  if (jsonSchema) {
    args.push('--json-schema', JSON.stringify(jsonSchema));
  }

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: cleanEnv(),
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`claude exited with code ${code}: ${stderr}`));
        return;
      }

      let parsed: ClaudeResult;
      try {
        parsed = JSON.parse(stdout) as ClaudeResult;
      } catch {
        reject(
          new Error(
            `Failed to parse claude output as JSON: ${stdout.slice(0, 500)}`,
          ),
        );
        return;
      }

      if (parsed.is_error === true) {
        reject(new Error(`Claude error: ${parsed.result}`));
        return;
      }

      resolve(parsed);
    });

    child.on('error', (err) => {
      reject(
        new Error(
          `Failed to spawn claude CLI. Is it installed? Error: ${err.message}`,
        ),
      );
    });

    // Write the prompt to stdin and close the stream so claude knows input is complete
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

/**
 * Invoke `claude -p` in raw text mode (no JSON envelope).
 *
 * Returns the raw text output directly. This gives Claude maximum output
 * space — no JSON wrapping overhead. Use for large outputs like wiki
 * page compilation where the response can be tens of thousands of tokens.
 */
export async function callClaudeRaw(
  prompt: string,
  model?: string,
  systemPrompt?: string,
): Promise<string> {
  const args = ['-p'];

  if (model) {
    args.push('--model', model);
  }

  if (systemPrompt) {
    args.push('--system-prompt', systemPrompt);
  }

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: cleanEnv(),
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`claude exited with code ${code}: ${stderr}`));
        return;
      }
      resolve(stdout);
    });

    child.on('error', (err) => {
      reject(
        new Error(
          `Failed to spawn claude CLI. Is it installed? Error: ${err.message}`,
        ),
      );
    });

    child.stdin.write(prompt);
    child.stdin.end();
  });
}

/**
 * Parse structured output from a ClaudeResult and validate against a Zod schema.
 *
 * When `--json-schema` is used, Claude's `result` field contains the structured
 * data as a JSON string. This helper does the second JSON.parse() to extract
 * that data, then validates it against the provided Zod schema for type safety.
 *
 * @param result - The ClaudeResult from callClaude()
 * @param schema - A Zod schema to validate the parsed data against
 * @returns The validated and typed object
 * @throws Error if the result can't be parsed as JSON or fails schema validation
 */
export function parseStructuredOutput<T>(
  result: ClaudeResult,
  schema: z.ZodType<T>,
): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.result);
  } catch {
    throw new Error(
      `Failed to parse structured output as JSON: ${result.result.slice(0, 500)}`,
    );
  }

  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    const issues = validated.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Structured output failed schema validation:\n${issues}`);
  }

  return validated.data;
}
