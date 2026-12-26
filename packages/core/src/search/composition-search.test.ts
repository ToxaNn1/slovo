import { describe, expect, it } from 'vitest';

import type { FeatureSwitch } from '@slovo/contracts';

import { createFakeBackend } from '../fakes/fake-backend';
import { openComposition } from '../index';
import { createMemoryContentPort } from '../testing';
import { fakeClock, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** An Edition whose Mix holds only the Category `test`, with Search on unless `off` names it. */
const edition = (off: readonly FeatureSwitch[] = []) =>
  testEdition({
    isFeatureEnabled: (feature) => !off.includes(feature),
    languageTraits: { apostrophes: ['ʼ', "'", '’'], sortLocale: 'uk' },
    searchLetters: { ґ: 'г' },
    userSettingDefaults: { mix: { kinds: { correction: false } } },
  });

const content = createMemoryContentPort({
  categories: [
    { id: 'test', displayName: 'Тест', description: 'Тест.', tone: 'loud' },
    { id: 'other', displayName: 'Інше', description: 'Інше.', tone: 'loud' },
  ],
  words: [
    word('w_quiet', { lemma: 'сумирний' }),
    word('w_polite', { lemma: 'ґречний' }),
    word('w_sad', { lemma: 'сумний', categoryId: 'other' }),
  ],
});

/** The Core composition of one app run, over fresh user state. */
async function run(off: readonly FeatureSwitch[] = []) {
  return openComposition({
    content,
    edition: edition(off),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: fakeClock().clock,
    random: { next: () => 0.25 },
  });
}

const lemmasFound = async (app: Awaited<ReturnType<typeof run>>, query: string) =>
  (await app.search.search(query)).words.map(({ lemma }) => lemma);

describe("the composition's Search", () => {
  it('builds what it reads in turns of the device schedule, and a query waits for them', async () => {
    const { clock, advance } = fakeClock();
    const turns: (() => void)[] = [];
    const app = await openComposition({
      content,
      edition: edition(),
      userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
      clock,
      random: { next: () => 0.25 },
      schedule: (turn, delay) => {
        if (delay === 0) turns.push(turn);
        return () => undefined;
      },
    });
    advance(10);

    let found: string[] | undefined;
    void lemmasFound(app, 'сум').then((lemmas) => (found = lemmas));
    await settle();
    expect(found).toBeUndefined();
    expect(turns.length).toBeGreaterThan(0);
    while (turns.length > 0) {
      for (const turn of turns.splice(0)) turn();
      await settle();
    }

    expect(found).toEqual(['сумирний', 'сумний']);
  });

  it("finds Words out of the Mix, reading letters as the Edition's `searchLetters` say", async () => {
    const app = await run();

    expect(await lemmasFound(app, 'сум')).toEqual(['сумирний', 'сумний']);
    expect(await lemmasFound(app, 'гре')).toEqual(['ґречний']);
  });

  it('leaves out an Entry hidden from its card, and finds it again once restored', async () => {
    const app = await run();

    await app.hide({ kind: 'entry', entryId: 'w_quiet' });
    expect(await lemmasFound(app, 'сум')).toEqual(['сумний']);

    await app.unhide({ kind: 'entry', entryId: 'w_quiet' });
    expect(await lemmasFound(app, 'сум')).toEqual(['сумирний', 'сумний']);
  });

  it('answers a query of 2 letters, Stress marks and spaces aside, while Search is on', async () => {
    const app = await run();

    expect(['су', ' гр ', 'жжж'].map((query) => app.search.answers(query))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['', 'с', ' с ', 'с́'].map((query) => app.search.answers(query))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect((await run(['search'])).search.answers('сум')).toBe(false);
  });

  it('answers «За значенням» from 3 letters, Stress marks and spaces aside, while Search is on', async () => {
    const app = await run();

    expect(['сум', ' гра ', 'до́м'].map((query) => app.search.answersByMeaning(query))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['су', ' гр ', 'до́'].map((query) => app.search.answersByMeaning(query))).toEqual([
      false,
      false,
      false,
    ]);
    expect((await run(['search'])).search.answersByMeaning('сум')).toBe(false);
  });

  it('finds nothing while the Edition turns Search off', async () => {
    const app = await run(['search']);

    expect(await lemmasFound(app, 'сум')).toEqual([]);
  });

  it('keeps the query a result was opened from, newest first, until cleared', async () => {
    const app = await run();

    await app.recentQueries.resultOpened('сум');
    await app.recentQueries.resultOpened('гре');
    expect(await app.recentQueries.list()).toEqual(['гре', 'сум']);

    await app.recentQueries.clear();
    expect(await app.recentQueries.list()).toEqual([]);
  });
});

/** The UA Edition's letters, so a query of them is one word of the Edition's letters. */
const ukAlphabet = 'а б в г ґ д е є ж з и і ї й к л м н о п р с т у ф х ц ч ш щ ь ю я'.split(' ');

/** The Core composition of one app run with the fake backend, the reader sharing statistics unless `shared` is false. */
async function runWithBackend({ shared = true }: { shared?: boolean } = {}) {
  const server = createFakeBackend();
  const records = new Map(shared ? [] : [['settings.shareCounters', 'false']]);
  const app = await openComposition({
    content,
    edition: testEdition({
      locale: 'uk',
      languageTraits: {
        alphabet: ukAlphabet,
        lemmaPunctuation: ['-'],
        apostrophes: ['ʼ', "'", '’'],
        sortLocale: 'uk',
      },
      userSettingDefaults: { mix: { kinds: { correction: false } } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock().clock,
    random: { next: () => 0.25 },
    backend: server.backend,
  });
  /** Searches each query in turn, as a reader settles on one after another. */
  const searchAll = async (...queries: readonly string[]) => {
    for (const query of queries) await app.search.search(query);
    await settle();
  };
  return { server, app, searchAll };
}

describe('a query Search found nothing for, sent to the backend', () => {
  it("sends a one-word miss of the Edition's letters with the Edition, once, trimmed and without a Session", async () => {
    const { server, searchAll } = await runWithBackend();

    await searchAll(' Жовтогарячий ', 'жовтогарячий', 'Жовтогарячий', 'пʼятірка', 'будь-що');

    expect(server.counters.searchNotFound).toEqual([
      { body: { editionId: 'test', query: 'Жовтогарячий' }, session: undefined },
      { body: { editionId: 'test', query: 'пʼятірка' }, session: undefined },
      { body: { editionId: 'test', query: 'будь-що' }, session: undefined },
    ]);
  });

  it('sends nothing for a query that found something or that Search still asks to keep typing', async () => {
    const { server, searchAll } = await runWithBackend();

    await searchAll('сум', 'жо');

    expect(server.calls).not.toContain('counters.searchNotFound');
  });

  it('sends no query of several words, with a digit or another sign, or over 30 characters', async () => {
    const { server, searchAll } = await runWithBackend();

    await searchAll(
      'жовта хата',
      'жовт2',
      'жовт!',
      '-жовт',
      'жовт-',
      'до́м',
      'abcd',
      'ж'.repeat(31),
    );

    expect(server.calls).not.toContain('counters.searchNotFound');
  });

  it('sends a miss of exactly 30 characters', async () => {
    const { server, searchAll } = await runWithBackend();

    await searchAll('ж'.repeat(30));

    expect(server.counters.searchNotFound.map(({ body }) => body.query)).toEqual(['ж'.repeat(30)]);
  });

  it('sends nothing while the reader does not share statistics', async () => {
    const { server, searchAll } = await runWithBackend({ shared: false });

    await searchAll('жовтогарячий');

    expect(server.calls).not.toContain('counters.searchNotFound');
  });

  it('drops a failed send: the results stay the same and the query is not sent again', async () => {
    const { server, app, searchAll } = await runWithBackend();
    server.failNext('server-error');

    const results = await app.search.search('жовтогарячий');
    await searchAll('жовтогарячий', 'жовтенький');

    expect(results.words).toEqual([]);
    expect(server.calls.filter((call) => call === 'counters.searchNotFound')).toHaveLength(2);
    expect(server.counters.searchNotFound.map(({ body }) => body.query)).toEqual(['жовтенький']);
  });

  it('never makes Search wait for the backend', async () => {
    const { server, app } = await runWithBackend();
    const release = server.hold();

    await expect(app.search.search('жовтогарячий')).resolves.toMatchObject({ words: [] });
    release();
    await settle();
    expect(server.counters.searchNotFound).toHaveLength(1);
  });
});
