import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WordSchema } from '@slovo/contracts';
import { EDITIONS_DIR, openEditionWithoutRecords } from '@slovo/language-pack/edition';

import type { Model, ModelCall } from './backends';
import type { GateReport } from './gate';
import {
  OWN_SOURCE,
  REWRITER_SYSTEM,
  rewriteSummary,
  rewriteWords,
  type RewriteResult,
} from './rewrite';

const CONFIG = openEditionWithoutRecords(EDITIONS_DIR, 'uk').config;

/** The day of the run: the public domain is counted from its year. */
const TODAY = new Date('2026-12-14T09:00:00Z');

const USAGE = { input: 900, output: 120, cacheRead: 0, cacheWrite: 0 };

/** A model with no network behind it: each call is kept, each answer is the next the test gives. */
function fakeModel(...answers: (string | Error)[]): Model & { calls: ModelCall[] } {
  const calls: ModelCall[] = [];
  return {
    calls,
    complete(call) {
      calls.push(call);
      const answer = answers.shift();
      if (answer === undefined) return Promise.reject(new Error('the test gave no more answers'));
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve({ text: answer, usage: USAGE });
    },
  };
}

/** A Word draft as `source:words` writes it with the Category left as `?`: dictionary text, no Category. */
function sourced(id: string, more: Record<string, unknown> = {}) {
  return {
    id,
    lemma: 'кожум’як',
    stress: [3],
    partOfSpeech: 'noun',
    gender: 'masculine',
    primaryDefinition: 'Майстер, що вичиняє шкури; чинбар.',
    examples: [
      { text: 'Кожум’яки мили шкури в річці.', author: 'Марко Вовчок' },
      { text: 'Кожум’як прийшов до міста.', author: 'Олесь Гончар' },
    ],
    etymology: 'Складне утворення з основ кож- і мʼяк-.',
    rarity: 4,
    sources: [
      { title: 'Горох: тлумачення (СУМ-11)', url: 'https://goroh.pp.ua/Тлумачення/кожум’як' },
    ],
    ...more,
  };
}

/** The rewrite of the draft above as the model answers it. */
function rewriteAnswer(more: Record<string, unknown> = {}) {
  return JSON.stringify({
    categoryId: 'old-crafts',
    primaryDefinition: 'Ремісник, який вичиняв сирі шкури й робив із них м’яку шкіру.',
    extraDefinitions: [],
    keptExamples: [0],
    ownExamples: ['Дід розповідав, що його прадід був кожум’якою на Подолі.'],
    etymology: 'Слово складене з «кожа» та «м’якити», тобто той, хто м’якшить шкури.',
    ...more,
  });
}

let workDir: string;
let drafts: string;

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'slovo-rewrite-'));
  drafts = join(workDir, 'drafts');
  mkdirSync(drafts);
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

function writeDrafts(...records: { id: string }[]) {
  for (const record of records) {
    writeFileSync(join(drafts, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`);
  }
}

function readDraft(id: string): unknown {
  const draft: unknown = JSON.parse(readFileSync(join(drafts, `${id}.json`), 'utf8'));
  return draft;
}

/** Each outcome as `<outcome>` or `<outcome>: <reason>`. */
function verdicts({ outcomes }: RewriteResult): string[] {
  return outcomes.map((one) => ('reason' in one ? `${one.outcome}: ${one.reason}` : one.outcome));
}

/** The model step on the drafts folder; a folder it cannot read fails the test. */
async function rewrite(model: Model, gate?: GateReport) {
  const result = await rewriteWords({ folder: drafts, config: CONFIG, model, gate, today: TODAY });
  if (!result.ok) throw new Error(result.problems.join('\n'));
  return result;
}

describe('the model step, pass 1: the rewrite of sourced drafts', () => {
  it('sets a Category from the list and writes the Edition’s own text, which the Word schema takes', async () => {
    writeDrafts(sourced('w_000001'));
    const model = fakeModel(rewriteAnswer());

    const result = await rewrite(model);

    expect(result.outcomes).toEqual([
      expect.objectContaining({ file: 'w_000001.json', outcome: 'rewritten', usage: USAGE }),
    ]);
    const draft = readDraft('w_000001');
    expect(draft).toEqual({
      id: 'w_000001',
      lemma: 'кожум’як',
      stress: [3],
      partOfSpeech: 'noun',
      gender: 'masculine',
      primaryDefinition: 'Ремісник, який вичиняв сирі шкури й робив із них м’яку шкіру.',
      examples: [
        { text: 'Кожум’яки мили шкури в річці.', author: 'Марко Вовчок' },
        { text: 'Дід розповідав, що його прадід був кожум’якою на Подолі.' },
      ],
      etymology: 'Слово складене з «кожа» та «м’якити», тобто той, хто м’якшить шкури.',
      categoryId: 'old-crafts',
      rarity: 4,
      sources: [{ title: OWN_SOURCE }],
    });
    expect(WordSchema.safeParse(draft).success).toBe(true);
    expect(result.usage).toEqual(USAGE);
  });

  it('asks with the owner’s system prompt, the draft and every Category that needs no Word History, described', async () => {
    writeDrafts(sourced('w_000001'));
    const model = fakeModel(rewriteAnswer());

    await rewrite(model);

    const [call] = model.calls;
    expect(call?.system).toBe(REWRITER_SYSTEM);
    expect(call?.prompt).toContain('кожум’як');
    expect(call?.prompt).toContain('Майстер, що вичиняє шкури; чинбар.');
    expect(call?.prompt).toContain('old-crafts');
    expect(call?.prompt).toContain(
      CONFIG.categories.find(({ id }) => id === 'old-crafts')?.description,
    );
    for (const id of CONFIG.categoriesRequiringHistory) expect(call?.prompt).not.toContain(id);
  });

  it('refuses a Category that needs a Word History and leaves the draft as it was', async () => {
    writeDrafts(sourced('w_000001'));
    const [history] = CONFIG.categoriesRequiringHistory;
    const model = fakeModel(rewriteAnswer({ categoryId: history }));

    const result = await rewrite(model);

    expect(verdicts(result)[0]).toMatch(/^refused: .*Category/u);
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
  });

  it('refuses a Category the Edition does not have', async () => {
    writeDrafts(sourced('w_000001'));

    const result = await rewrite(fakeModel(rewriteAnswer({ categoryId: 'pirates' })));

    expect(result.outcomes[0]?.outcome).toBe('refused');
  });

  it('refuses an answer that breaks its schema, and one that is no JSON', async () => {
    writeDrafts(sourced('w_000001'), sourced('w_000002'));
    const model = fakeModel(rewriteAnswer({ ownExamples: undefined }), 'Ось переписане слово.');

    const result = await rewrite(model);

    expect(result.outcomes.map(({ outcome }) => outcome)).toEqual(['refused', 'refused']);
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
    expect(readDraft('w_000002')).toEqual(sourced('w_000002'));
  });

  it('refuses a rewrite the Word schema refuses', async () => {
    writeDrafts(sourced('w_000001'));

    const result = await rewrite(fakeModel(rewriteAnswer({ primaryDefinition: '' })));

    expect(result.outcomes[0]?.outcome).toBe('refused');
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
  });

  it('keeps up to two own Examples after the quoted ones', async () => {
    writeDrafts(sourced('w_000001'));
    const own = [
      'Дід розповідав, що його прадід був кожум’якою на Подолі.',
      'Кожум’як вичинив шкуру за тиждень.',
    ];

    await rewrite(fakeModel(rewriteAnswer({ keptExamples: [], ownExamples: own })));

    expect(readDraft('w_000001')).toHaveProperty(
      'examples',
      own.map((text) => ({ text })),
    );
  });

  it('states the owner’s rules on Examples in the system prompt', async () => {
    writeDrafts(sourced('w_000001'));
    const model = fakeModel(rewriteAnswer());

    await rewrite(model);

    const system = model.calls[0]?.system ?? '';
    expect(system).toContain('2 або 3 приклади');
    expect(system).toContain('[…]');
    expect(system).toContain('«..»');
    expect(system).toContain('Франко');
  });

  it('refuses keeping an Example that has no author to quote', async () => {
    writeDrafts(sourced('w_000001', { examples: [{ text: 'Кожум’як ішов.' }] }));

    const result = await rewrite(fakeModel(rewriteAnswer({ keptExamples: [0] })));

    expect(result.outcomes[0]?.outcome).toBe('refused');
  });

  it('drops a draft no Category fits', async () => {
    writeDrafts(sourced('w_000001'));

    const result = await rewrite(fakeModel(rewriteAnswer({ categoryId: 'none' })));

    expect(verdicts(result)[0]).toMatch(/^dropped: .*Category/u);
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
  });

  it('keeps the Category the list gave and leaves the etymology out when the model has none reliable', async () => {
    writeDrafts(sourced('w_000001', { categoryId: 'household-crafts' }));

    await rewrite(fakeModel(rewriteAnswer({ etymology: null })));

    const draft = readDraft('w_000001');
    expect(draft).toMatchObject({ categoryId: 'household-crafts' });
    expect(draft).not.toHaveProperty('etymology');
  });

  it('reports a failed call as refused and goes on with the next draft', async () => {
    writeDrafts(sourced('w_000001'), sourced('w_000002'));
    const model = fakeModel(new Error('claude -p exited 1: limit reached'), rewriteAnswer());

    const result = await rewrite(model);

    expect(verdicts(result)[0]).toMatch(/^refused: .*limit reached/u);
    expect(verdicts(result)[1]).toBe('rewritten');
  });

  it('skips a draft already in the Edition’s own words, so a rerun asks nothing twice', async () => {
    writeDrafts(
      sourced('w_000001', { sources: [{ title: OWN_SOURCE }], categoryId: 'old-crafts' }),
    );
    const model = fakeModel();

    const result = await rewrite(model);

    expect(model.calls).toEqual([]);
    expect(result.outcomes).toEqual([]);
  });

  it('rewrites only the drafts a sourced gate passed', async () => {
    writeDrafts(sourced('w_000001'), sourced('w_000002'));
    const model = fakeModel(rewriteAnswer());
    const gate: GateReport = {
      mode: 'sourced',
      counts: { pass: 1, fix: 0, drop: 1 },
      drafts: [
        {
          file: 'w_000001.json',
          id: 'w_000001',
          lemma: 'кожум’як',
          notes: [],
          applied: [],
          verdict: 'drop',
          reason: 'verify miss',
          retry: false,
        },
        {
          file: 'w_000002.json',
          id: 'w_000002',
          lemma: 'кожум’як',
          notes: [],
          applied: [],
          verdict: 'pass',
        },
      ],
    };

    const result = await rewrite(model, gate);

    expect(result.outcomes.map(({ file }) => file)).toEqual(['w_000002.json']);
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
  });
});

/** A draft after pass 1, in the Edition's own words. */
function rewrittenDraft(id: string, more: Record<string, unknown> = {}) {
  return {
    id,
    lemma: 'кожум’як',
    stress: [3],
    partOfSpeech: 'noun',
    gender: 'masculine',
    primaryDefinition: 'Ремісник.',
    examples: [{ text: 'Дід розповідав, що його прадід був кожум’якою на Подолі.' }],
    categoryId: 'old-crafts',
    rarity: 4,
    sources: [{ title: OWN_SOURCE }],
    ...more,
  };
}

const LENGTH_FLAG =
  'games: the primary Definition is 9 characters, not 35–80 like the collection’s, so it stands out; Вгадай слово: чинбар, швець, гончар; Значення слова: …';

function fixGate(...flags: string[]): GateReport {
  return {
    mode: 'rewritten',
    counts: { pass: 1, fix: 1, drop: 0 },
    drafts: [
      {
        file: 'w_000001.json',
        id: 'w_000001',
        lemma: 'кожум’як',
        notes: [],
        applied: [],
        verdict: 'fix',
        flags,
      },
      {
        file: 'w_000002.json',
        id: 'w_000002',
        lemma: 'кожум’як',
        notes: [],
        applied: [],
        verdict: 'pass',
      },
    ],
  };
}

/** The corpus usage `source:words` writes beside a draft, `words/usage/<id>.json` (ADR 0196). */
function writeUsage(id: string, usage: unknown) {
  mkdirSync(join(workDir, 'usage'), { recursive: true });
  writeFileSync(join(workDir, 'usage', `${id}.json`), `${JSON.stringify(usage, null, 2)}\n`);
}

const CORPUS_USAGE = {
  grac: {
    hits: 61,
    perMillion: 0.04,
    lines: ['там жили [кожум’яки] та ковалі', 'старий [кожум’як] мочив шкури'],
  },
  plug: {
    count: 3,
    sentences: [
      {
        author: 'Іван Нечуй-Левицький',
        work: 'Кайдашева сім’я',
        year: 1879,
        text: 'Кожум’яки на Подолі вичиняли шкури.',
      },
      {
        author: 'Петро Невідомий',
        work: 'Оповідання',
        year: 1930,
        text: 'Кожум’як вийшов на поріг.',
      },
      { author: 'Панас Мирний', work: 'Повія', text: 'Між кожум’яками сварка.' },
    ],
  },
};

describe('the model step, pass 1, with the corpus usage beside the draft (ADR 0196)', () => {
  it('gives ГРАК lines as a basis not to quote, and only public-domain PluG sentences, numbered', async () => {
    writeDrafts(sourced('w_000001'));
    writeUsage('w_000001', CORPUS_USAGE);
    const model = fakeModel(rewriteAnswer());

    await rewrite(model);

    const prompt = model.calls[0]?.prompt ?? '';
    expect(prompt).toContain('ГРАК');
    expect(prompt).toContain('старий [кожум’як] мочив шкури');
    expect(prompt).toMatch(/не цитуй/u);
    expect(prompt).toContain(
      '0. «Кожум’яки на Подолі вичиняли шкури.» — Іван Нечуй-Левицький, «Кайдашева сім’я», 1879',
    );
    expect(prompt).toContain('1. «Між кожум’яками сварка.» — Панас Мирний, «Повія»');
    expect(prompt).not.toContain('Петро Невідомий');
    expect(model.calls[0]?.schema['required']).toContain('plugExamples');
  });

  it('quotes the PluG sentences the answer names as Examples with their author', async () => {
    writeDrafts(sourced('w_000001'));
    writeUsage('w_000001', CORPUS_USAGE);

    const result = await rewrite(fakeModel(rewriteAnswer({ keptExamples: [], plugExamples: [1] })));

    expect(verdicts(result)).toEqual(['rewritten']);
    expect(readDraft('w_000001')).toMatchObject({
      examples: [
        { text: 'Між кожум’яками сварка.', author: 'Панас Мирний' },
        { text: 'Дід розповідав, що його прадід був кожум’якою на Подолі.' },
      ],
    });
  });

  it('refuses a PluG number the prompt did not offer, and leaves the draft as it was', async () => {
    writeDrafts(sourced('w_000001'));
    writeUsage('w_000001', CORPUS_USAGE);

    const result = await rewrite(fakeModel(rewriteAnswer({ plugExamples: [2] })));

    expect(verdicts(result)[0]).toMatch(/^refused: .*plugExamples/u);
    expect(readDraft('w_000001')).toEqual(sourced('w_000001'));
  });

  it('offers no corpus lines when the draft has no usage file', async () => {
    writeDrafts(sourced('w_000001'));
    const model = fakeModel(rewriteAnswer());

    await rewrite(model);

    expect(model.calls[0]?.prompt).not.toContain('ГРАК');
    expect(model.calls[0]?.prompt).not.toContain('PluG');
  });

  it('refuses a draft whose usage file breaks its schema', async () => {
    writeDrafts(sourced('w_000001'));
    writeUsage('w_000001', { grac: { hits: 'many' } });

    const result = await rewrite(fakeModel(rewriteAnswer()));

    expect(verdicts(result)[0]).toMatch(/^refused: .*usage/u);
  });
});

describe('the model step, pass 2: the fix of what the gate flagged', () => {
  it('asks only about the fix drafts, with the flags and the options shown, and sets the flagged field', async () => {
    writeDrafts(rewrittenDraft('w_000001'), rewrittenDraft('w_000002'));
    const definition = 'Ремісник, який вичиняв сирі шкури й робив із них м’яку шкіру.';
    const model = fakeModel(JSON.stringify({ changes: { primaryDefinition: definition } }));

    const result = await rewrite(model, fixGate(LENGTH_FLAG));

    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]?.prompt).toContain(LENGTH_FLAG);
    expect(result.outcomes).toEqual([
      expect.objectContaining({ file: 'w_000001.json', outcome: 'fixed', usage: USAGE }),
    ]);
    expect(readDraft('w_000001')).toEqual(
      rewrittenDraft('w_000001', { primaryDefinition: definition }),
    );
    expect(readDraft('w_000002')).toEqual(rewrittenDraft('w_000002'));
  });

  it('refuses an answer that touches a field no flag names, and leaves the draft as it was', async () => {
    writeDrafts(rewrittenDraft('w_000001'));
    const model = fakeModel(
      JSON.stringify({
        changes: {
          primaryDefinition: 'Ремісник, який вичиняв сирі шкури й робив із них м’яку шкіру.',
          categoryId: 'household-crafts',
        },
      }),
    );

    const result = await rewrite(model, fixGate(LENGTH_FLAG));

    expect(verdicts(result)[0]).toMatch(/^refused: .*categoryId/u);
    expect(readDraft('w_000001')).toEqual(rewrittenDraft('w_000001'));
  });

  it('lets a flag on the form fields change the gender, and a content rule its own field', async () => {
    writeDrafts(rewrittenDraft('w_000001', { gender: 'feminine' }));
    const model = fakeModel(
      JSON.stringify({
        changes: { gender: 'masculine', ownExamples: ['Кожум’як вичинив шкуру за тиждень.'] },
      }),
    );

    const result = await rewrite(
      model,
      fixGate(
        'games: no option of «Вгадай слово» ends like «кожум’як», so the form fields may be wrong; Вгадай слово: …',
        'check: REFUSED own-example (examples.0.text): the sentence does not show the meaning',
      ),
    );

    expect(result.outcomes[0]?.outcome).toBe('fixed');
    expect(readDraft('w_000001')).toEqual(
      rewrittenDraft('w_000001', {
        gender: 'masculine',
        examples: [{ text: 'Кожум’як вичинив шкуру за тиждень.' }],
      }),
    );
  });

  it('lets an examples flag drop a quoted Example and replace the own ones', async () => {
    writeDrafts(
      rewrittenDraft('w_000001', {
        examples: [
          { text: 'Кожум’яки мили шкури в річці.', author: 'Марко Вовчок' },
          { text: 'Кожум’як прийшов до міста.', author: 'Олесь Гончар' },
          { text: 'Дід розповідав, що його прадід був кожум’якою на Подолі.' },
        ],
      }),
    );
    const model = fakeModel(
      JSON.stringify({
        changes: { keptExamples: [0], ownExamples: ['Кожум’як вичинив шкуру за тиждень.'] },
      }),
    );

    const result = await rewrite(
      model,
      fixGate(
        'examples: Example 1 is by Олесь Гончар, whom the public-domain table does not know: drop the Example (keptExamples) or write the Edition’s own',
      ),
    );

    expect(result.outcomes[0]?.outcome).toBe('fixed');
    expect(readDraft('w_000001')).toHaveProperty('examples', [
      { text: 'Кожум’яки мили шкури в річці.', author: 'Марко Вовчок' },
      { text: 'Кожум’як вичинив шкуру за тиждень.' },
    ]);
  });

  it('refuses a fix that sets a Category needing a Word History', async () => {
    writeDrafts(rewrittenDraft('w_000001'));
    const [history] = CONFIG.categoriesRequiringHistory;
    const model = fakeModel(JSON.stringify({ changes: { categoryId: history } }));

    const result = await rewrite(model, fixGate('check: REFUSED unknown-category (categoryId): …'));

    expect(result.outcomes[0]?.outcome).toBe('refused');
  });
});

describe('the tokens of the model step', () => {
  it('prints each call’s tokens and the run’s sum, as `claude -p` reports them', async () => {
    writeDrafts(sourced('w_000001'), sourced('w_000002'));
    const result = await rewrite(fakeModel(rewriteAnswer(), rewriteAnswer({ categoryId: 'none' })));

    expect(rewriteSummary(result)).toEqual([
      'rewritten\tw_000001.json\tкожум’як\ttokens 900 in, 120 out',
      'dropped\tw_000002.json\tкожум’як\ttokens 900 in, 120 out\tno Category of the Edition fits it',
      '2 drafts: 1 rewritten, 0 fixed, 1 dropped, 0 refused; tokens 1800 in, 240 out',
    ]);
  });
});
