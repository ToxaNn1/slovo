import type { Idiom, Word } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import type { Model, ModelCall } from './backends';
import {
  POOL_SOLVER_SYSTEM,
  POOL_WRITER_SYSTEM,
  poolBatchLine,
  poolHtmlPage,
  poolSolverOn,
  poolSolverPrompt,
  poolWriterOn,
  poolWriterPrompt,
  shownOf,
  type PoolEntry,
  type PoolResult,
} from './write-pools';

const word = (lemma: string, overrides: Partial<Word> = {}): Word => ({
  kind: 'word',
  id: `w_${lemma}`,
  lemma,
  stress: [0],
  partOfSpeech: 'adverb',
  primaryDefinition: `Значення ${lemma}.`,
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'time',
  rarity: 4,
  sources: [{ title: 'СУМ-11' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
  ...overrides,
});

const IDIOM: Idiom = {
  kind: 'idiom',
  id: 'i_zmusu',
  expression: 'з мусу',
  idiomType: 'idiom',
  primaryDefinition: 'З примусу.',
  extraDefinitions: [],
  examples: [],
  sources: [{ title: 'СФУМ' }],
  outOfGame: false,
  retired: false,
};

const A = word('рано');
const B = word('зарання');
const C = word('вдосвіта');

const USAGE = { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 };

function fakeModel(): Model & { calls: ModelCall[] } {
  const calls: ModelCall[] = [];
  return {
    calls,
    complete(call) {
      calls.push(call);
      return Promise.resolve({ text: '{}', usage: USAGE });
    },
  };
}

describe('what the pool writer is sent', () => {
  it('numbers each asked Entry with its meaning, kind, pool so far and candidates', () => {
    expect(
      poolWriterPrompt({
        entries: [
          { asked: A, candidates: [B], already: [C] },
          { asked: IDIOM, candidates: [B, C] },
        ],
      }),
    ).toBe(
      [
        '## 1. Запис w_рано: рано',
        'Значення: Значення рано.',
        'Частина мови: adverb',
        '',
        'Уже в пулі (не повторюй, доповни до 6–10):',
        'w_вдосвіта · вдосвіта — Значення вдосвіта.',
        '',
        'Кандидати:',
        'w_зарання · зарання — Значення зарання.',
        '',
        '## 2. Запис i_zmusu: з мусу',
        'Значення: З примусу.',
        'Тип фразеологізму: idiom',
        '',
        'Кандидати:',
        'w_зарання · зарання — Значення зарання.',
        'w_вдосвіта · вдосвіта — Значення вдосвіта.',
      ].join('\n'),
    );
  });

  it('asks the model with the writer’s rules and a schema of kept ids', async () => {
    const model = fakeModel();
    const answer = await poolWriterOn(model).write({ entries: [{ asked: A, candidates: [B] }] });
    expect(answer).toEqual({ text: '{}', usage: USAGE });
    expect(model.calls[0]?.schema['required']).toEqual(['entries']);
    expect(model.calls).toStrictEqual([
      {
        system: POOL_WRITER_SYSTEM,
        prompt: poolWriterPrompt({ entries: [{ asked: A, candidates: [B] }] }),
        schema: model.calls[0]?.schema,
      },
    ]);
  });
});

describe('what the pool solver is sent', () => {
  const asked = shownOf(word('рано', { extraDefinitions: ['Вчасно.', 'Завчасно.'] }));

  it('shows the meaning, the extra ones, each option and the pool for twins', () => {
    expect(
      poolSolverPrompt({
        entries: [
          {
            asked,
            options: [shownOf(word('b', { extraDefinitions: ['Ще.'] }))],
            pool: [shownOf(C)],
          },
          { asked: shownOf(IDIOM), options: [shownOf(B)], pool: [] },
        ],
      }),
    ).toBe(
      [
        '## 1. Запис w_рано: рано',
        'Правильне значення: Значення рано.',
        'Додаткові значення: Вчасно. | Завчасно.',
        '',
        'Варіанти:',
        'w_b · b — Значення b.',
        '    також: Ще.',
        '',
        'Уже в пулі (не оцінюй, лише для пар twins):',
        'w_вдосвіта · вдосвіта — Значення вдосвіта.',
        '',
        '## 2. Запис i_zmusu: з мусу',
        'Правильне значення: З примусу.',
        '',
        'Варіанти:',
        'w_зарання · зарання — Значення зарання.',
      ].join('\n'),
    );
  });

  it('asks the model at low effort with the solver’s questions', async () => {
    const model = fakeModel();
    const request = { entries: [{ asked, options: [shownOf(B)], pool: [] }] };
    await poolSolverOn(model).ask(request);
    expect(model.calls[0]?.schema['required']).toEqual(['entries']);
    expect(model.calls).toStrictEqual([
      {
        system: POOL_SOLVER_SYSTEM,
        prompt: poolSolverPrompt(request),
        schema: model.calls[0]?.schema,
        effort: 'low',
      },
    ]);
  });
});

const MODELS = { writerModel: 'claude-opus-5-5', solverModel: 'claude-sonnet-5-5' };
const NONE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const base = { windows: [], writerUsage: NONE, solverUsage: NONE };

describe('a batch’s line and page', () => {
  const results: PoolResult[] = [
    {
      ...base,
      asked: A,
      verdict: 'pass',
      pool: [B],
      writerUsage: { input: 1_000_000, output: 100_000, cacheRead: 10, cacheWrite: 20 },
      solverUsage: { input: 500_000, output: 0, cacheRead: 0, cacheWrite: 0 },
      windows: [{ kept: [B, C], dropped: [{ entry: C, reason: 'синонім <рано>' }] }],
    },
    {
      ...base,
      asked: { ...B, distractorIds: ['w_вдосвіта', 'w_нема'] },
      verdict: 'fail',
      pool: [],
      writerUsage: { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 },
    },
    { ...base, asked: C, verdict: 'error', problem: 'the writer failed: <limit>' },
  ];

  it('counts the verdicts and sums each model’s tokens and cost', () => {
    expect(poolBatchLine('03', results, MODELS)).toBe(
      'batch 03: 3 written: 1 pass, 1 fail, 1 error; ' +
        'writer 1000033 in, 100001 out, about $6.0001; ' +
        'solver 500000 in, 0 out, about $1.0000',
    );
    expect(poolBatchLine('03', [], { writerModel: 'x', solverModel: 'y' })).toBe(
      'batch 03: 0 written: 0 pass, 0 fail, 0 error; writer 0 in, 0 out, no price for x; solver 0 in, 0 out, no price for y',
    );
  });

  it('shows each Entry numbered, its pool before and after, what was dropped and why', () => {
    const byId = new Map<string, PoolEntry>([[C.id, C]]);
    const html = poolHtmlPage('03', results, MODELS, byId);
    const sections = html.split('<section').slice(1);
    expect(sections).toHaveLength(3);
    expect(sections[0]).toContain('<h2>1. рано · <span class="verdict">PASS</span></h2>');
    expect(sections[0]).toContain('<p class="muted">пулу немає</p>');
    expect(sections[0]).toContain(
      '<h3>СТАЛО</h3><ul><li><b>зарання</b> <span class="muted">w_зарання</span> — Значення зарання.</li></ul>',
    );
    expect(sections[0]).toContain(
      'Відкинув сліпий розв’язувач: 1; вікон: 1; $7.0001</summary><ul><li><b>вдосвіта</b> <span class="muted">w_вдосвіта</span> — Значення вдосвіта.<br><span class="why">синонім &lt;рано&gt;</span></li></ul>',
    );
    expect(sections[0]).not.toContain('<p class="why">');
    expect(sections[1]).toContain('<h2>2. зарання · <span class="verdict">FAIL</span></h2>');
    expect(sections[1]).toContain(
      '<h3>БУЛО</h3><ul><li><b>вдосвіта</b> <span class="muted">w_вдосвіта</span> — Значення вдосвіта.</li><li>w_нема</li></ul>',
    );
    expect(sections[1]).toContain('<h3>СТАЛО</h3><ul></ul>');
    expect(sections[2]).toContain('<p class="why">the writer failed: &lt;limit&gt;</p>');
    expect(sections[2]).toContain('<h3>СТАЛО</h3><ul></ul>');
    expect(sections[2]).toContain('</ul></details>\n</section>');
    expect(html).toContain('</section>\n<section');
  });
});
