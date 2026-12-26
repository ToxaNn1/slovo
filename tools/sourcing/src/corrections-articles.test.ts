import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LANGUAGE_MODEL } from './goroh';
import { sourceCorrections, type Fetch } from './index';
import { editionWithSnapshot, seededRandom } from './test-support';

const USAGE = 'https://goroh.pp.ua/Слововживання/';

interface Block {
  readonly headword?: string;
  readonly body?: string;
  readonly citation?: string;
  readonly rows?: readonly (readonly string[])[];
}

/** A goroh «Слововживання» page of the given article blocks. */
function usagePage(...blocks: Block[]): string {
  const html = blocks.map(({ headword, body, citation, rows }) => {
    const table =
      rows === undefined
        ? ''
        : `<div class="table-container"><table><thead><tr><th>НЕ</th><th>ТАК</th></tr></thead><tbody>${rows
            .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
            .join('')}</tbody></table></div>`;
    const source = citation === undefined ? '' : `<div class='source-info'>${citation}</div>`;
    const inner =
      body === undefined ? '' : `<div class="article-block__body">${body}${table}${source}</div>`;
    return `<div class="article-block">${headword === undefined ? '' : `<h2>${headword}</h2>`}${inner}</div>`;
  });
  return `<html><body><div class="page">${html.join('')}</div></body></html>`;
}

/** Runs the list over goroh pages keyed by form; any other page is goroh's 404, `dead` fails. */
async function run(list: string, pages: Record<string, string> = {}, dead = false) {
  const fetch: Fetch = (url) => {
    if (dead) return Promise.reject(new TypeError('fetch failed'));
    const address = decodeURI(url);
    const body = address.startsWith(USAGE) ? pages[address.slice(USAGE.length)] : undefined;
    return Promise.resolve(body === undefined ? { status: 404, body: '' } : { status: 200, body });
  };
  let time = 0;
  const workDir = mkdtempSync(join(tmpdir(), 'slovo-corrections-'));
  const outDir = join(workDir, 'review');
  const result = await sourceCorrections({
    formList: list,
    edition: editionWithSnapshot({}),
    outDir,
    cacheDir: join(workDir, 'cache'),
    fetch,
    clock: {
      now: () => time,
      sleep: (ms) => {
        time += ms;
        return Promise.resolve();
      },
    },
    random: seededRandom(),
  });
  const entries = (result.ok ? ['drafts', 'incomplete'] : []).flatMap((folder) => {
    const dir = join(outDir, 'corrections', folder);
    return readdirSync(dir).map(
      (name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as Record<string, unknown>,
    );
  });
  const outcome = result.ok ? result.report.lemmas[0] : undefined;
  return { result, entries, outcome, draft: outcome?.drafts[0] };
}

const CITATION = 'Мова – не калька';

describe('sourceCorrections over goroh usage articles', () => {
  it('reads a form of several words, its fields split by any run of blanks', async () => {
    const { result, draft } = await run('на протязі \t calque   school\n', {
      'на протязі': usagePage({ headword: 'на протязі', body: 'Правильніше: протягом' }),
    });

    expect(result.ok).toBe(true);
    expect(draft?.summary).toMatchObject({ text: 'на протязі', group: 'calque' });
  });

  it('refuses a line with no form before its type and Category', async () => {
    const { result } = await run('calque school\n');

    expect(result).toEqual({
      ok: false,
      errors: ['Line 1: Expected "<non-standard form> <correction type> <category id>"'],
    });
  });

  it('names the form goroh has no page for, and a dead host by its error', async () => {
    const missing = await run('тимбільше surzhyk conversation\n');
    const dead = await run('тимбільше surzhyk conversation\n', {}, true);

    expect(missing.outcome?.flags).toEqual([
      { kind: 'no-entry', message: 'goroh has no «Слововживання» article for "тимбільше"' },
    ]);
    expect(dead.outcome?.drafts).toEqual([]);
    expect(dead.outcome?.flags).toEqual([
      { kind: 'fetch-failed', message: expect.stringMatching(/fetch failed/) as string },
    ]);
  });

  it('drafts from a page with no article about the form, citing goroh and saying so', async () => {
    const { draft, entries } = await run('вірно russianism conversation\n', {
      вірно: usagePage({ headword: 'правильно', body: 'Інше.', citation: CITATION }),
    });

    expect(entries).toEqual([
      {
        id: expect.any(String) as string,
        nonStandardForm: 'вірно',
        correctionType: 'russianism',
        categoryId: 'conversation',
        sources: [{ title: 'Горох. Слововживання', url: `${USAGE}вірно` }],
      },
    ]);
    expect(draft?.headword).toBe('вірно');
    expect(draft?.summary).toEqual({
      text: 'вірно',
      group: 'russianism',
      examples: 0,
      definition: '',
    });
    expect(draft?.flags).toEqual([
      { kind: 'missing-data', message: 'goroh has no article about "вірно" on its page' },
    ]);
  });

  it('reads the standard forms after «Правильніше:», each once and bare', async () => {
    const { entries, draft } = await run('вірно russianism conversation\n', {
      вірно: usagePage({
        headword: 'ВІРНО',
        body: 'Не так. Правильніше: правильно;; слушно, правильно, точно і т.д..:',
        citation: CITATION,
      }),
    });

    expect(entries[0]).toMatchObject({
      standardEquivalents: ['правильно', 'слушно', 'точно і т.д'],
      explanation: 'Не так. Правильніше: правильно;; слушно, правильно, точно і т.д..:',
      sources: [{ title: CITATION, url: `${USAGE}вірно` }],
    });
    expect(draft?.headword).toBe('ВІРНО');
    expect(draft?.summary.definition).toBe(
      'Не так. Правильніше: правильно;; слушно, правильно, точно і т.д..:',
    );
    expect(draft?.flags).toEqual([
      { kind: 'missing-data', message: 'the article prints no example pair' },
    ]);
  });

  it('flags an article that names no standard form, and leaves out an empty explanation', async () => {
    const { entries, draft } = await run('вірно russianism conversation\n', {
      вірно: usagePage({
        headword: 'вірно',
        body: '',
        citation: CITATION,
        rows: [['Вірно сказано.', 'Правильно сказано.']],
      }),
    });

    expect(entries[0]).not.toHaveProperty('explanation');
    expect(entries[0]).not.toHaveProperty('standardEquivalents');
    expect(draft?.summary).toMatchObject({ examples: 1, definition: '' });
    expect(draft?.flags).toEqual([
      { kind: 'missing-data', message: 'the article names no standard equivalent' },
    ]);
  });

  it('reads an article without a body or a citation as empty', async () => {
    const { entries, draft } = await run('вірно russianism conversation\n', {
      вірно: usagePage({ body: 'без заголовка' }, { headword: 'вірно' }),
    });

    expect(entries[0]).toMatchObject({ sources: [{ title: '', url: `${USAGE}вірно` }] });
    expect(entries[0]).not.toHaveProperty('explanation');
    expect(draft?.flags.map((flag) => flag.message)).toEqual([
      'the article prints no example pair',
      'the article names no standard equivalent',
    ]);
  });

  it('takes the first full row of the table as the example pair', async () => {
    const { entries } = await run('вірно russianism conversation\n', {
      вірно: usagePage({
        headword: 'вірно',
        body: 'Правильніше: правильно',
        citation: CITATION,
        rows: [['Один'], ['Вірно.', ''], ['Вірно кажеш.', 'Правильно кажеш.']],
      }),
    });

    expect(entries[0]).toMatchObject({
      examplePair: { nonStandard: 'Вірно кажеш.', standard: '**Правильно** кажеш.' },
    });
  });

  it('leaves out the articles a language model wrote, naming them, and drafts from the rest', async () => {
    const { outcome, draft } = await run('вірно russianism conversation\n', {
      вірно: usagePage(
        { headword: 'вірно 1', body: 'Правильніше: точно', citation: `${LANGUAGE_MODEL}, 2024` },
        { headword: 'вірно 2', body: 'Правильніше: слушно', citation: LANGUAGE_MODEL },
        {
          headword: 'вірно',
          body: 'Правильніше: правильно',
          citation: `Словник. ${LANGUAGE_MODEL}`,
        },
      ),
    });

    expect(outcome?.flags).toEqual([
      {
        kind: 'check',
        message: `goroh articles left out because «${LANGUAGE_MODEL}» wrote them: вірно 1; вірно 2`,
      },
    ]);
    expect(draft?.headword).toBe('вірно');
  });

  it('adds no flag of its own to a page no language model wrote', async () => {
    const { outcome } = await run('вірно russianism conversation\n', {
      вірно: usagePage({ headword: 'вірно', body: 'Правильніше: правильно', citation: CITATION }),
    });

    expect(outcome?.flags).toEqual([]);
  });

  it.each([
    ['один два три чотири', 'два три чотири пять', 'два три чотири **пять**'],
    ['один два три', 'нуль один два три', '**нуль** один два три'],
    ['три один два', 'один два три', 'один два **три**'],
    ['один два три', 'три один два', '**три** один два'],
    ['один два три чотири', 'один пять три шість', 'один **пять** три **шість**'],
    ['а б в г д', 'а в б г д', 'а **в** б г д'],
    ['а б в г', 'б а г в', '**б** а **г** в'],
    ['один два три', 'один, Два чотири', 'один, Два **чотири**'],
  ])('marks in %j → %j the words a longest common run leaves: %j', async (from, to, marked) => {
    const { entries } = await run('вірно russianism conversation\n', {
      вірно: usagePage({
        headword: 'вірно',
        body: 'Правильніше: правильно',
        citation: CITATION,
        rows: [[from, to]],
      }),
    });

    expect(entries[0]).toMatchObject({ examplePair: { nonStandard: from, standard: marked } });
  });
});
