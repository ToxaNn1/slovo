import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  blindCheck,
  blindItem,
  costUsd,
  markdownReport,
  promptFor,
  seededRandom,
  summaryLine,
  type BlindItem,
  type BlindResult,
  type Solver,
  type SolverQuestion,
} from './blind-check';

const toolDir = fileURLToPath(new URL('..', import.meta.url));

const CORRECTION = {
  id: 'c_vykl01',
  nonStandardForm: 'виключення',
  standardEquivalents: ['виняток'],
  examplePair: {
    nonStandard: 'Це правило без **виключень**.',
    standard: 'Це правило без **винятків**.',
  },
  distractors: ['вилучень', 'випадків', 'вимірів'],
};

function item(): BlindItem {
  const parsed = blindItem(CORRECTION, 'c_vykl01');
  if (parsed.kind !== 'item') throw new Error('The sample Correction does not parse');
  return parsed.item;
}

/** What the fake solver answers to each test; by default a solver that cannot tell. */
interface Script {
  optionsOnly?: (options: readonly string[]) => string;
  gap?: (options: readonly string[]) => string;
  distractorAlone?: (candidate: string) => string;
  full?: (options: readonly string[]) => string;
}

const USAGE = { input: 100, output: 20, cacheRead: 0, cacheWrite: 0 };
const pick = (options: readonly string[], option: string, confidence = 0.5) =>
  JSON.stringify({ choice: options.indexOf(option) + 1, confidence, reason: 'так' });
const right = (options: readonly string[], confidence = 0.5) =>
  pick(options, 'винятків', confidence);
const wrong = (options: readonly string[], confidence = 0.5) =>
  pick(options, options.find((option) => option !== 'винятків') ?? '', confidence);

/** A solver with no network: it answers each question as the script says. */
function fakeSolver(script: Script = {}): Solver & { readonly asked: SolverQuestion[] } {
  const asked: SolverQuestion[] = [];
  return {
    asked,
    ask(question) {
      asked.push(question);
      const text = (() => {
        switch (question.test) {
          case 'optionsOnly':
            return (script.optionsOnly ?? wrong)(question.options);
          case 'gap':
            return (script.gap ?? ((options) => right(options, 0.5)))(question.options);
          case 'distractorAlone':
            return (
              script.distractorAlone ??
              (() => JSON.stringify({ fits: false, reason: 'інше значення' }))
            )(question.candidate);
          case 'full':
            return (script.full ?? right)(question.options);
        }
      })();
      return Promise.resolve({ text, usage: USAGE });
    },
  };
}

async function check(script: Script = {}) {
  const solver = fakeSolver(script);
  const run = await blindCheck([item()], { solver, random: seededRandom(7) });
  const [result] = run.results;
  if (result === undefined) throw new Error('No result');
  return { result, run, solver };
}

/** The tests that found the standard form easy to guess. */
function hints(result: BlindResult) {
  if (result.verdict === 'error') throw new Error(result.problem);
  return result.outcomes.flatMap(({ test, outcome }) => (outcome === 'hint' ? [test] : []));
}

describe('a Correction with its own Distractors as the blind solver reads it', () => {
  it('takes the form its standard sentence marks as the right option', () => {
    expect(item()).toMatchObject({
      standardForm: 'винятків',
      nonStandardPart: 'виключень',
      sentence: 'Це правило без виключень.',
      gappedSentence: 'Це правило без ___.',
    });
  });

  it('shows each Distractor in the case the right answer has in the sentence, as the game does', () => {
    const atStart = {
      ...CORRECTION,
      examplePair: { nonStandard: '**Виключень** немає.', standard: '**Винятків** немає.' },
    };
    const parsed = blindItem(atStart, 'c');
    expect(parsed.kind === 'item' && parsed.item.distractors).toEqual([
      'Вилучень',
      'Випадків',
      'Вимірів',
    ]);
  });

  it('skips a Correction without own Distractors and names a broken one', () => {
    const { distractors: _distractors, ...without } = CORRECTION;
    expect(blindItem(without, 'a.json').kind).toBe('skip');
    expect(blindItem({ ...CORRECTION, distractors: ['один'] }, 'b.json')).toMatchObject({
      kind: 'problem',
    });
  });
});

describe('the four blind tests', () => {
  it('passes a Correction whose Distractors hold up in every test', async () => {
    const { result, solver } = await check();
    expect(result).toMatchObject({ verdict: 'pass', rejected: [] });
    expect(solver.asked.map((question) => question.test)).toEqual([
      'optionsOnly',
      'optionsOnly',
      'optionsOnly',
      'gap',
      'distractorAlone',
      'distractorAlone',
      'distractorAlone',
      'full',
    ]);
  });

  it('shuffles the options with the injected random, the same seed the same order', async () => {
    const orders = async (seed: number) => {
      const solver = fakeSolver();
      await blindCheck([item()], { solver, random: seededRandom(seed) });
      return solver.asked.flatMap((question) =>
        question.test === 'optionsOnly' ? [question.options.join(',')] : [],
      );
    };
    const first = await orders(1);
    expect(await orders(1)).toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(1);
  });

  it('a: passes with a hint when the options alone give the standard form away 2 times of 3', async () => {
    let asked = 0;
    const { result } = await check({
      optionsOnly: (options) => (++asked === 2 ? wrong(options) : right(options)),
    });
    expect(result).toMatchObject({ verdict: 'pass', failed: [] });
    expect(hints(result)).toEqual(['optionsOnly']);
  });

  it('a: gives no hint when the options alone give it away once of 3', async () => {
    let asked = 0;
    const { result } = await check({
      optionsOnly: (options) => (++asked === 1 ? right(options) : wrong(options)),
    });
    expect(result).toMatchObject({ verdict: 'pass' });
    expect(hints(result)).toEqual([]);
  });

  it('b: passes with a hint when the gapped sentence alone gives the standard form with confidence 0.8', async () => {
    const { result } = await check({ gap: (options) => right(options, 0.8) });
    expect(result).toMatchObject({ verdict: 'pass', failed: [] });
    expect(hints(result)).toEqual(['gap']);
  });

  it('b: gives no hint on a right pick under 0.8 and a confident wrong one', async () => {
    expect(hints((await check({ gap: (options) => right(options, 0.79) })).result)).toEqual([]);
    expect(hints((await check({ gap: (options) => wrong(options, 0.95) })).result)).toEqual([]);
  });

  it('c: rejects a Distractor that could be the right replacement, with the reason', async () => {
    const { result } = await check({
      distractorAlone: (candidate) =>
        JSON.stringify({
          fits: candidate === 'випадків',
          reason: candidate === 'випадків' ? 'теж підходить' : 'ні',
        }),
    });
    expect(result).toMatchObject({
      verdict: 'fail',
      failed: ['distractorAlone'],
      rejected: [{ distractor: 'випадків', reason: 'теж підходить' }],
    });
  });

  it('d: flags the question when the full question misses the standard form', async () => {
    const { result } = await check({ full: (options) => wrong(options) });
    expect(result).toMatchObject({ verdict: 'fail', failed: ['full'] });
  });

  it('gives an error, never a pass, when the solver answers no JSON or the wrong shape', async () => {
    for (const script of [
      { full: () => 'Відповідь: 2' },
      { gap: () => JSON.stringify({ choice: 5, confidence: 0.1, reason: '' }) },
      { distractorAlone: () => JSON.stringify({ fits: 'так' }) },
    ] satisfies Script[]) {
      const { result } = await check(script);
      expect(result.verdict).toBe('error');
      if (result.verdict === 'error') expect(result.problem).toMatch(/not the JSON asked for/);
    }
  });

  it('reads the JSON out of text around it, a ```json fence or braces in its strings', async () => {
    const { result } = await check({
      gap: (options) => `Ось відповідь:\n\`\`\`json\n${right(options, 0.5)}\n\`\`\`\nГотово.`,
      full: (options) =>
        `${JSON.stringify({ choice: options.indexOf('винятків') + 1, confidence: 0.9, reason: 'дужки } { у поясненні' })}\n\nПояснення: «винятків» {норма}.`,
    });
    expect(result.verdict).toBe('pass');
  });

  it('asks a question again once when its answer is malformed, and goes on with the second', async () => {
    let fullCalls = 0;
    const { result, solver } = await check({
      full: (options) => {
        fullCalls++;
        return fullCalls === 1
          ? '{"choice": 3, "confidence": 0.8, "reason": "Дієслово «бракувати» вимагає "чого""}'
          : right(options);
      },
    });
    expect(result.verdict).toBe('pass');
    expect(solver.asked.filter((question) => question.test === 'full')).toHaveLength(2);
  });

  it('gives an error with the whole answer when the second one is malformed too', async () => {
    const long = `{"choice": 3, "reason": "${'Дієслово «бракувати» вимагає родового відмінка. '.repeat(5)}" кінець`;
    const { result, solver } = await check({ full: () => long });
    expect(solver.asked.filter((question) => question.test === 'full')).toHaveLength(2);
    expect(result.verdict).toBe('error');
    if (result.verdict === 'error') expect(result.problem).toContain(long);
  });

  it('counts the tokens of every call, those of a malformed answer and its retry too', async () => {
    const { run } = await check({ full: () => 'не JSON' });
    expect(run.usage).toEqual({ input: 900, output: 180, cacheRead: 0, cacheWrite: 0 });
  });
});

describe('what the solver is shown', () => {
  it('shows the options alone in test a, the gapped standard sentence in b, never the answer', async () => {
    const { solver } = await check();
    const prompts = Object.fromEntries(
      solver.asked.map((question) => [question.test, promptFor(question)]),
    );
    expect(prompts['optionsOnly']).not.toMatch(/правило|виключ/);
    expect(prompts['gap']).toContain('Це правило без ___.');
    expect(prompts['gap']).not.toMatch(/виключ/);
    expect(prompts['distractorAlone']).toContain('виключень');
    expect(prompts['distractorAlone']).not.toContain('винятків');
  });
});

describe('the report', () => {
  it('names the verdict, the failed tests and each rejected Distractor with its reason', async () => {
    const { run } = await check({
      gap: (options) => right(options, 0.9),
      distractorAlone: (candidate) =>
        JSON.stringify({ fits: candidate === 'вилучень', reason: 'теж норма' }),
    });
    const report = markdownReport(run, { solverModel: 'claude-sonnet-5-6', seed: 7 });
    expect(report).toContain('c_vykl01');
    expect(report).toContain('FAIL');
    expect(report).toContain('- failed: c (each Distractor alone)\n');
    expect(report).toContain('- b (gap): hint, ');
    expect(report).toContain('вилучень: теж норма');
    expect(summaryLine(run, 'claude-sonnet-5-6')).toBe(
      '1 checked: 0 pass, 1 fail, 0 error; tokens 800 in, 160 out; about $0.0032',
    );
  });

  it('prices the solver model, and none it does not know', () => {
    expect(costUsd(USAGE, 'claude-sonnet-5-6')).toBeCloseTo(0.0004);
    expect(costUsd(USAGE, 'some-model')).toBeUndefined();
  });
});

describe('pnpm content blind-check', () => {
  function blindCheckCli(args: string[], env: Record<string, string> = {}) {
    const { INIT_CWD: _initCwd, ANTHROPIC_API_KEY: _key, ...rest } = process.env;
    return spawnSync(
      join(toolDir, 'node_modules/.bin/tsx'),
      [
        '--disable-warning=ExperimentalWarning',
        join(toolDir, 'src/cli.ts'),
        'blind-check',
        '--edition',
        'uk',
        ...args,
      ],
      { encoding: 'utf8', env: { ...rest, SLOVO_API_URL: '', ...env } },
    );
  }

  it('refuses a solver that is the writer model', () => {
    const run = blindCheckCli(['--solver', 'claude-opus-5-6'], { ANTHROPIC_API_KEY: 'test' });
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/solver must not be the writer model claude-opus-5-6/);
  });

  it('stops with a clear message on --via api without ANTHROPIC_API_KEY, before it reads anything', () => {
    const run = blindCheckCli(['--via', 'api']);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/ANTHROPIC_API_KEY is not set/);
  });
});
