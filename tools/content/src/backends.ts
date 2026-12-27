/**
 * The language models the content tools ask, behind one port: the paid API
 * on `$ANTHROPIC_API_KEY`, or the Claude subscription through `claude -p`
 * (the default: the owner's decision of 08.12 is one API run, then the
 * subscription only). Answers are JSON text, parsed where they are used.
 */
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import {
  answerSchemaFor,
  promptFor,
  SOLVER_SYSTEM,
  type Solver,
  type SolverAnswer,
} from './blind-check';

/** One request: the system prompt, the user's text and the JSON schema the answer follows. */
export interface ModelCall {
  readonly system: string;
  readonly prompt: string;
  readonly schema: Record<string, unknown>;
  /** Low for the solver's short answers; the model's default when left out. */
  readonly effort?: 'low';
}

/** A model behind a backend. A refused, cut-off or failed call rejects. */
export interface Model {
  complete(call: ModelCall): Promise<SolverAnswer>;
}

export const VIA = ['subscription', 'api'] as const;
export type Via = (typeof VIA)[number];

export function isVia(value: string): value is Via {
  return (VIA as readonly string[]).includes(value);
}

/** Room for the JSON answer and the reasoning before it. */
const MAX_TOKENS = 8000;

/**
 * A model on the API: the answer held to the call's JSON schema. No
 * temperature: Sonnet 5.6 refuses a non-default one. No fallback model: a
 * fallback could be the writer model.
 */
export function apiModel(apiKey: string, model: string): Model {
  const client = new Anthropic({ apiKey });
  return {
    async complete({ system, prompt, schema, effort }) {
      const message = await client.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system,
        output_config: {
          ...(effort === undefined ? {} : { effort }),
          format: { type: 'json_schema', schema },
        },
        messages: [{ role: 'user', content: prompt }],
      });
      if (message.stop_reason !== 'end_turn') {
        throw new Error(`${model} stopped with ${String(message.stop_reason)}`);
      }
      const { usage } = message;
      return {
        text: message.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join(''),
        usage: {
          input: usage.input_tokens,
          output: usage.output_tokens,
          cacheRead: usage.cache_read_input_tokens ?? 0,
          cacheWrite: usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}

/** Runs a command in `cwd` with the input on stdin; injected so the tests run no CLI. */
export type Run = (
  command: string,
  args: readonly string[],
  input: string,
  options: { cwd: string },
) => Promise<{ status: number | null; stdout: string; stderr: string }>;

const spawnRun: Run = (command, args, input, { cwd }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (status) => {
      resolve({ status, stdout, stderr });
    });
    child.stdin.end(input);
  });

/** What `claude -p --output-format json` prints. */
const ClaudeResult = z.object({
  is_error: z.boolean().default(false),
  result: z.string(),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    cache_read_input_tokens: z.number().default(0),
    cache_creation_input_tokens: z.number().default(0),
  }),
});

const FENCED = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

/**
 * What keeps `claude -p` lean: no tools, configured MCP servers, slash
 * commands, settings or hooks. With them, and run from the repo with its
 * CLAUDE.md, every call cost about 57k input tokens (#2625); without, about
 * 13k, some 12k of them the tools of the built-in Claude in Chrome server,
 * which `--strict-mcp-config` keeps.
 */
const LEAN = [
  '--strict-mcp-config',
  '--tools',
  '',
  '--disable-slash-commands',
  '--setting-sources',
  '',
] as const;

/**
 * A model on the Claude subscription: one lean `claude -p` per call, run from
 * the temp dir so no CLAUDE.md is read, the system prompt as its own flag and
 * the JSON schema in the prompt, as `--json-schema` takes a second turn. The
 * tokens are those the CLI reports.
 */
export function subscriptionModel(model: string, run: Run = spawnRun): Model {
  return {
    async complete({ system, prompt, schema, effort }) {
      const input = [
        prompt,
        `Answer only with one JSON object that follows this JSON schema, no other text:\n${JSON.stringify(schema)}`,
      ].join('\n\n');
      const { status, stdout, stderr } = await run(
        'claude',
        [
          '-p',
          '--model',
          model,
          '--output-format',
          'json',
          '--system-prompt',
          system,
          ...(effort === undefined ? [] : ['--effort', effort]),
          ...LEAN,
        ],
        input,
        { cwd: tmpdir() },
      );
      if (status !== 0) {
        throw new Error(`claude -p exited ${String(status)}: ${stderr.trim() || stdout.trim()}`);
      }
      let json: unknown;
      try {
        json = JSON.parse(stdout);
      } catch {
        json = undefined;
      }
      const parsed = ClaudeResult.safeParse(json);
      if (!parsed.success) {
        throw new Error(`claude -p printed no result JSON: ${stdout.slice(0, 120)}`);
      }
      const { is_error: isError, result, usage } = parsed.data;
      if (isError) throw new Error(`claude -p: ${result}`);
      const text = result.trim();
      return {
        text: FENCED.exec(text)?.[1] ?? text,
        usage: {
          input: usage.input_tokens,
          output: usage.output_tokens,
          cacheRead: usage.cache_read_input_tokens,
          cacheWrite: usage.cache_creation_input_tokens,
        },
      };
    },
  };
}

/** The model the backend names. */
export function modelVia(via: Via, model: string, apiKey: string): Model {
  return via === 'api' ? apiModel(apiKey, model) : subscriptionModel(model);
}

/** The blind solver on a model: one call per question, low effort. */
export function solverOn(model: Model): Solver {
  return {
    ask: (question) =>
      model.complete({
        system: SOLVER_SYSTEM,
        prompt: promptFor(question),
        schema: answerSchemaFor(question),
        effort: 'low',
      }),
  };
}
