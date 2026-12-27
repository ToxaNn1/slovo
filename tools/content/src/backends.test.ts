import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import { subscriptionModel, type Run } from './backends';

const SCHEMA = { type: 'object', properties: { fits: { type: 'boolean' } } };

/** A `claude` with no CLI behind it: it records each call and prints what the test says. */
function fakeClaude(
  stdout: string,
  status = 0,
): Run & { calls: { args: string[]; input: string; cwd: string }[] } {
  const calls: { args: string[]; input: string; cwd: string }[] = [];
  const run: Run = (command, args, input, { cwd }) => {
    calls.push({ args: [command, ...args], input, cwd });
    return Promise.resolve({ status, stdout, stderr: status === 0 ? '' : 'boom' });
  };
  return Object.assign(run, { calls });
}

const result = (text: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'result',
    is_error: false,
    result: text,
    usage: {
      input_tokens: 10,
      output_tokens: 5,
      cache_read_input_tokens: 100,
      cache_creation_input_tokens: 20,
    },
    ...extra,
  });

describe('the subscription backend: claude -p', () => {
  it('asks the named model for JSON, the system prompt apart and the schema in the prompt', async () => {
    const claude = fakeClaude(result('{"fits": false}'));
    const answer = await subscriptionModel('claude-sonnet-5-6', claude).complete({
      system: 'Ти суддя.',
      prompt: 'Чи підходить?',
      schema: SCHEMA,
    });
    expect(answer).toEqual({
      text: '{"fits": false}',
      usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 20 },
    });
    const [call] = claude.calls;
    expect(call?.args.slice(0, 6)).toEqual([
      'claude',
      '-p',
      '--model',
      'claude-sonnet-5-6',
      '--output-format',
      'json',
    ]);
    expect(call?.args).toContain('Ти суддя.');
    expect(call?.input).toContain('Чи підходить?');
    expect(call?.input).toContain(JSON.stringify(SCHEMA));
  });

  it('runs lean: no tools, MCP servers, slash commands or settings, from the temp dir', async () => {
    const claude = fakeClaude(result('{"fits": true}'));
    await subscriptionModel('m', claude).complete({ system: 'S', prompt: 'P', schema: SCHEMA });
    const [call] = claude.calls;
    expect(call?.args).toEqual([
      'claude',
      '-p',
      '--model',
      'm',
      '--output-format',
      'json',
      '--system-prompt',
      'S',
      '--strict-mcp-config',
      '--tools',
      '',
      '--disable-slash-commands',
      '--setting-sources',
      '',
    ]);
    expect(call?.cwd).toBe(tmpdir());
  });

  it('passes the effort the call asks for', async () => {
    const claude = fakeClaude(result('{"fits": true}'));
    await subscriptionModel('m', claude).complete({
      system: 'S',
      prompt: 'P',
      schema: SCHEMA,
      effort: 'low',
    });
    const args = claude.calls[0]?.args ?? [];
    expect(args.slice(args.indexOf('--effort'))).toEqual([
      '--effort',
      'low',
      '--strict-mcp-config',
      '--tools',
      '',
      '--disable-slash-commands',
      '--setting-sources',
      '',
    ]);
  });

  it('takes the JSON out of a fenced block', async () => {
    const claude = fakeClaude(result('```json\n{"fits": true}\n```'));
    const answer = await subscriptionModel('m', claude).complete({
      system: '',
      prompt: '',
      schema: SCHEMA,
    });
    expect(answer.text).toBe('{"fits": true}');
  });

  it('rejects on an error result, a failed process, or output that is not its JSON', async () => {
    const call = (claude: Run) =>
      subscriptionModel('m', claude).complete({ system: '', prompt: '', schema: SCHEMA });
    await expect(call(fakeClaude(result('limit', { is_error: true })))).rejects.toThrow(/limit/);
    await expect(call(fakeClaude('', 1))).rejects.toThrow(/boom/);
    await expect(call(fakeClaude('not json'))).rejects.toThrow(/claude -p/);
  });
  it('puts the schema after the prompt, a blank line between', async () => {
    const claude = fakeClaude(result('  {"fits": true}\n'));
    const answer = await subscriptionModel('m', claude).complete({
      system: '',
      prompt: 'P',
      schema: SCHEMA,
    });
    expect(claude.calls[0]?.input).toBe(
      `P\n\nAnswer only with one JSON object that follows this JSON schema, no other text:\n${JSON.stringify(SCHEMA)}`,
    );
    expect(answer.text).toBe('{"fits": true}');
  });

  it('says what a failed process printed, and the start of output that is not its JSON', async () => {
    const call = (claude: Run) =>
      subscriptionModel('m', claude).complete({ system: '', prompt: '', schema: SCHEMA });
    const quiet: Run = () => Promise.resolve({ status: 1, stdout: '  out  ', stderr: '  ' });
    await expect(call(quiet)).rejects.toThrow(/^claude -p exited 1: out$/);
    const long = 'x'.repeat(200);
    await expect(call(fakeClaude(long))).rejects.toThrow(
      new RegExp(`^claude -p printed no result JSON: x{120}$`),
    );
    await expect(call(fakeClaude('{"result": 1}'))).rejects.toThrow(/printed no result JSON/);
  });
});
