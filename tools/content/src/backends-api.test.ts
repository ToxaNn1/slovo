import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answerSchemaFor, promptFor, SOLVER_SYSTEM, type SolverQuestion } from './blind-check';
import { apiModel, isVia, modelVia, solverOn, subscriptionModel, type Model } from './backends';

/** The messages the fake API was sent, and the message it answers with next. */
const api = vi.hoisted(() => {
  const keys: unknown[] = [];
  const sent: Record<string, unknown>[] = [];
  const answer: Record<string, unknown> = {};
  return { keys, sent, answer };
});

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: (body: Record<string, unknown>) => {
        api.sent.push(body);
        return Promise.resolve(api.answer);
      },
    };
    constructor(options: unknown) {
      api.keys.push(options);
    }
  },
}));

const SCHEMA = { type: 'object' };

function message(more: Record<string, unknown> = {}) {
  return {
    stop_reason: 'end_turn',
    content: [
      { type: 'thinking', thinking: 'hm' },
      { type: 'text', text: '{"fits":' },
      { type: 'text', text: ' true}' },
    ],
    usage: {
      input_tokens: 11,
      output_tokens: 7,
      cache_read_input_tokens: 3,
      cache_creation_input_tokens: 2,
    },
    ...more,
  };
}

beforeEach(() => {
  api.keys.length = 0;
  api.sent.length = 0;
  api.answer = message();
});

describe('the API backend', () => {
  it('asks the model for the answer to the schema and joins its text blocks', async () => {
    const answer = await apiModel('sk-test', 'claude-x').complete({
      system: 'S',
      prompt: 'P',
      schema: SCHEMA,
    });
    expect(api.keys).toEqual([{ apiKey: 'sk-test' }]);
    expect(api.sent).toStrictEqual([
      {
        model: 'claude-x',
        max_tokens: 8000,
        system: 'S',
        output_config: { format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: 'P' }],
      },
    ]);
    expect(answer).toEqual({
      text: '{"fits": true}',
      usage: { input: 11, output: 7, cacheRead: 3, cacheWrite: 2 },
    });
  });

  it('passes the effort on, and counts cache tokens the API leaves out as 0', async () => {
    api.answer = message({ usage: { input_tokens: 1, output_tokens: 2 } });
    const answer = await apiModel('k', 'm').complete({
      system: 'S',
      prompt: 'P',
      schema: SCHEMA,
      effort: 'low',
    });
    expect(api.sent[0]?.['output_config']).toEqual({
      effort: 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    });
    expect(answer.usage).toEqual({ input: 1, output: 2, cacheRead: 0, cacheWrite: 0 });
  });

  it('rejects a refused or cut-off answer', async () => {
    const call = () => apiModel('k', 'm').complete({ system: '', prompt: '', schema: SCHEMA });
    api.answer = message({ stop_reason: 'refusal' });
    await expect(call()).rejects.toThrow('m stopped with refusal');
    api.answer = message({ stop_reason: 'max_tokens' });
    await expect(call()).rejects.toThrow('m stopped with max_tokens');
    api.answer = message({ stop_reason: 'schema_enforcement_failed' });
    await expect(call()).rejects.toThrow('m stopped with schema_enforcement_failed');
  });
});

describe('the backend a run names', () => {
  it('knows only the subscription and the API', () => {
    expect(isVia('api')).toBe(true);
    expect(isVia('subscription')).toBe(true);
    expect(isVia('cli')).toBe(false);
  });

  it('takes the API for `api`, the subscription otherwise', async () => {
    await modelVia('api', 'm', 'k').complete({ system: '', prompt: '', schema: SCHEMA });
    expect(api.sent).toHaveLength(1);
    const dir = fakeClaudeOnPath(
      '{"is_error":false,"result":"{}","usage":{"input_tokens":1,"output_tokens":1}}',
    );
    try {
      await modelVia('subscription', 'm', 'k').complete({ system: '', prompt: '', schema: SCHEMA });
      expect(api.sent).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const PATH = process.env['PATH'] ?? '';

afterEach(() => {
  process.env['PATH'] = PATH;
});

/** A `claude` on PATH that saves its stdin beside itself and prints `stdout`. */
function fakeClaudeOnPath(stdout: string, status = 0, stderr = '') {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-claude-'));
  const script = join(dir, 'claude');
  writeFileSync(
    script,
    [
      '#!/bin/sh',
      `cat > "${join(dir, 'stdin')}"`,
      `pwd > "${join(dir, 'cwd')}"`,
      `printf '%s' '${stdout}'`,
      `printf '%s' '${stderr}' >&2`,
      `exit ${String(status)}`,
    ].join('\n'),
  );
  chmodSync(script, 0o755);
  process.env['PATH'] = `${dir}${delimiter}${PATH}`;
  return dir;
}

describe('the subscription backend’s process', () => {
  it('feeds the prompt on stdin and reads the JSON the CLI prints', async () => {
    const dir = fakeClaudeOnPath(
      '{"is_error":false,"result":"{\\"ok\\":1}","usage":{"input_tokens":4,"output_tokens":5}}',
    );
    try {
      const answer = await subscriptionModel('m').complete({
        system: 'S',
        prompt: 'Питання',
        schema: SCHEMA,
      });
      expect(answer).toEqual({
        text: '{"ok":1}',
        usage: { input: 4, output: 5, cacheRead: 0, cacheWrite: 0 },
      });
      expect(readFileSync(join(dir, 'stdin'), 'utf8')).toMatch(/^Питання\n\n/u);
      expect(realpathSync(readFileSync(join(dir, 'cwd'), 'utf8').trim())).toBe(
        realpathSync(tmpdir()),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('says what the CLI printed to stderr when it fails', async () => {
    const dir = fakeClaudeOnPath('', 3, '  limit hit  ');
    try {
      await expect(
        subscriptionModel('m').complete({ system: '', prompt: '', schema: SCHEMA }),
      ).rejects.toThrow('claude -p exited 3: limit hit');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects when there is no CLI to run', async () => {
    process.env['PATH'] = mkdtempSync(join(tmpdir(), 'slovo-empty-'));
    await expect(
      subscriptionModel('m').complete({ system: '', prompt: '', schema: SCHEMA }),
    ).rejects.toThrow(/ENOENT/);
  });
});

describe('the blind solver on a model', () => {
  it('asks each question once, at low effort, with its prompt and schema', async () => {
    const calls: unknown[] = [];
    const model: Model = {
      complete: (call) => {
        calls.push(call);
        return Promise.resolve({
          text: '{}',
          usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
        });
      },
    };
    const question: SolverQuestion = { test: 'optionsOnly', options: ['а', 'б'] };
    const answer = await solverOn(model).ask(question);
    expect(answer.text).toBe('{}');
    expect(calls).toEqual([
      {
        system: SOLVER_SYSTEM,
        prompt: promptFor(question),
        schema: answerSchemaFor(question),
        effort: 'low',
      },
    ]);
  });
});
