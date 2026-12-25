import type { SpotlightSnapshot } from '@slovo/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { Backend } from '../index';
import { openComposition } from '../index';
import { createFakeBackend, createMemoryContentPort } from '../testing';
import { analyticsInto, fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const TEXT = 'накастлик';
const MEANING = 'Тумбочка біля ліжка';
const DAY = 24 * 60 * 60_000;

/** The backend with every request it is sent kept as it was sent. */
function recording(backend: Backend): { backend: Backend; sent: unknown[] } {
  const sent: unknown[] = [];
  const over = (target: object): object =>
    new Proxy(target, {
      get(at, key) {
        const value: unknown = Reflect.get(at, key);
        return typeof value === 'function' || (typeof value === 'object' && value !== null)
          ? over(value)
          : value;
      },
      apply(at, self, input: unknown[]) {
        sent.push(input);
        return Reflect.apply(at as (...input: unknown[]) => unknown, self, input);
      },
    });
  return { backend: over(backend) as Backend, sent };
}

async function run({ records = new Map<string, string>(), off = [] as readonly string[] } = {}) {
  const time = fakeClock('2026-10-19T09:00:00.000Z');
  const events: [event: string, properties: unknown][] = [];
  const server = recording(createFakeBackend().backend);
  const reportError = vi.fn();
  let seed = 0;
  const app = await openComposition({
    content: createMemoryContentPort({
      words: [word('w_one', { lemma: 'один' }), word('w_two', { lemma: 'два' })],
    }),
    edition: testEdition({
      locale: 'uk',
      languageTraits: {
        alphabet: Array.from('абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'),
        lemmaPunctuation: ['-'],
        apostrophes: ['ʼ', "'", '’'],
        sortLocale: 'uk',
      },
      isFeatureEnabled: (feature) => !off.includes(feature),
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
    backend: server.backend,
    analytics: analyticsInto({
      track: (event, properties) => void events.push([event, properties]),
      stop: () => undefined,
    }),
    reportError,
  });
  const add = async (text = TEXT, meaning = MEANING) => {
    const result = await app.ownWords.add({ text, meaning, partOfSpeech: 'noun' });
    if (!result.ok) throw new Error(result.reason);
    return result.word.ownWordId;
  };
  const collection = async (name = 'Бабусині') => {
    const made = await app.collections.create(name);
    if (!made.ok) throw new Error(made.reason);
    return made.collection.id;
  };
  return {
    app,
    time,
    records,
    add,
    collection,
    sent: server.sent,
    events,
    reportError,
  };
}

describe('Own Words in a Collection', () => {
  it('stand among its Entries, newest first, and are never one of them', async () => {
    const { app, time, records, add, collection } = await run();
    const own = await add();
    const id = await collection();
    await app.collections.add(id, 'w_one');
    time.advance(1000);
    expect(await app.collections.addMany(id, [own, 'w_two', 'own-unknown'])).toBe(2);

    const seen = (of: typeof app) => ({
      items: of.collections
        .items(id)
        .map((item) => (item.kind === 'entry' ? item.entryId : item.word.text)),
      entries: of.collections.entries(id).map(({ entryId }) => entryId),
    });
    expect(seen(app).items).toHaveLength(3);
    expect(seen(app).items.at(-1)).toBe('w_one');
    expect(seen(app).items).toContain(TEXT);
    expect(seen(app).entries).toEqual(['w_two', 'w_one']);
    expect(app.collections.list[0]).toMatchObject({ count: 3, entryCount: 2 });
    expect(app.collections.list[0]?.newestLemmas).toContain(TEXT);
    expect(app.collections.has(id, own)).toBe(true);
    expect(app.collections.of(own).map((of) => of.id)).toEqual([id]);
    expect(seen((await run({ records })).app)).toEqual(seen(app));
  });

  it('follow an edit, leave with a delete and come back with its undo', async () => {
    const { app, add, collection } = await run();
    const own = await add();
    const id = await collection();
    await app.collections.add(id, own);
    const told = vi.fn();
    app.collections.subscribe(told);

    await app.ownWords.edit(own, { text: 'шафка', meaning: MEANING, partOfSpeech: 'noun' });
    expect(app.collections.list[0]?.newestLemmas).toEqual(['шафка']);

    const deleted = await app.ownWords.delete(own);
    expect(app.collections.list[0]).toMatchObject({ count: 0, newestLemmas: [] });
    expect(app.collections.has(id, own)).toBe(false);
    if (deleted === undefined) throw new Error('Nothing was deleted.');
    await app.ownWords.restore(deleted);
    expect(app.collections.items(id)).toHaveLength(1);
    expect(app.collections.items(id)).toBe(app.collections.items(id));
    expect(app.collections.entries('k_gone')).toBe(app.collections.entries('k_gone'));
    expect(told).toHaveBeenCalledTimes(3);
  });

  it('are taken out alone, and come back with a deleted Collection', async () => {
    const { app, add, collection } = await run();
    const own = await add();
    const id = await collection();
    await app.collections.addMany(id, [own, 'w_one']);
    const deleted = await app.collections.delete(id);
    if (deleted === undefined) throw new Error('Nothing was deleted.');
    await app.collections.restore(deleted);
    expect(app.collections.items(id)).toHaveLength(2);

    await app.collections.remove(id, own);
    expect(app.collections.items(id).map(({ kind }) => kind)).toEqual(['entry']);
  });

  it('are absent with the switch off, and kept', async () => {
    const { app, records, add, collection } = await run();
    const id = await collection();
    await app.collections.add(id, await add());

    const off = await run({ records, off: ['ownWords'] });
    expect(off.app.collections.list[0]).toMatchObject({ count: 0, newestLemmas: [] });
    expect((await run({ records })).app.collections.items(id)).toHaveLength(1);
  });
});

describe('Search', () => {
  it('finds an Own Word by its text, then by its meaning', async () => {
    const { app, add } = await run();
    await add();
    await add('шафка', 'Не накастлик, а менша');
    const found = async (query: string) =>
      (await app.search.search(query)).ownWords.map(({ text }) => text);

    expect(await found('НАКА')).toEqual([TEXT, 'шафка']);
    expect(await found('ліжк')).toEqual([TEXT]);
    expect(await found('кавун')).toEqual([]);
  });

  it('knows the Word the Edition already has, whatever its case', async () => {
    const { app } = await run();
    expect((await app.search.wordOf(' Один '))?.id).toBe('w_one');
    expect(await app.search.wordOf('оди')).toBeUndefined();
    expect(await app.search.wordOf('')).toBeUndefined();
  });
});

describe('The text of an Own Word', () => {
  const leaks = (value: unknown) =>
    [TEXT, MEANING].filter((text) => JSON.stringify(value).includes(text));

  it('never reaches Analytics, the backend, or an error report', async () => {
    const { app, time, add, collection, sent, events, reportError } = await run();
    // What the form asks while the reader types.
    await app.search.wordOf(TEXT);
    const own = await add();
    await app.ownWords.edit(own, { text: TEXT, meaning: `${MEANING}.`, partOfSpeech: 'noun' });
    const id = await collection();
    await app.collections.addMany(id, [own, 'w_one']);
    await app.search.search(TEXT);
    await app.search.search(TEXT.slice(0, 5));
    // A miss still goes, so the silence above is the Own Word's.
    await app.search.search('кавуняра');
    time.advance(DAY);
    await app.resume();
    await app.ownWords.mark(own, 'known');
    await app.analytics.sessionStarted();
    await app.ownWords.delete(own);
    await vi.waitFor(() => {
      expect(JSON.stringify(sent)).toContain('кавуняра');
    });

    expect(events.map(([event]) => event)).toEqual(
      expect.arrayContaining(['ownWordAdded', 'ownWordDeleted']),
    );
    expect(events).toContainEqual(['ownWordAdded', {}]);
    expect(leaks([events, sent, reportError.mock.calls])).toEqual([]);
    expect(JSON.stringify([events, sent])).not.toContain(own);
  });

  it('is in no Spotlight Snapshot', async () => {
    const { app, add, collection } = await run();
    const id = await collection();
    await app.collections.addMany(id, [await add(), 'w_one']);
    const forms = { one: '{count}', few: '{count}', many: '{count}', other: '{count}' };
    const snapshot: SpotlightSnapshot = await app.spotlight.snapshot({
      notificationBody: { ellipsis: '…', tipStandardForm: '{form}' },
      spotlight: { collection: forms },
    });
    expect(snapshot.entries.map(({ entry }) => entry.id)).toEqual(['w_one']);
    expect(leaks(snapshot)).toEqual([]);
  });

  it('is in no Collection Link, and a Collection of Own Words alone has none', async () => {
    const { app, add, collection, sent } = await run();
    const own = await add();
    const id = await collection();
    await app.collections.addMany(id, [own, 'w_one']);
    const strings = { message: '{name} {url}' };

    expect(await app.collectionSharing.share(id, strings)).toMatchObject({ ok: true });
    expect(JSON.stringify(sent)).toContain('w_one');
    expect(JSON.stringify(sent)).not.toContain(own);
    expect(leaks(sent)).toEqual([]);

    const only = await collection('Лише мої');
    await app.collections.add(only, own);
    expect(await app.collectionSharing.share(only, strings)).toEqual({
      ok: false,
      reason: 'empty',
    });
  });
});
