import { fitsSyncRecord, ID_PREFIX } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition, type OwnWordDraft } from '../index';
import { createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const DAY = 24 * 60 * 60_000;
const draft = (over: Partial<OwnWordDraft> = {}): OwnWordDraft => ({
  text: 'накастлик',
  meaning: 'Тумбочка біля ліжка.',
  partOfSpeech: 'noun',
  ...over,
});

async function run({
  records = new Map<string, string>(),
  time = fakeClock('2026-10-19T09:00:00.000Z'),
  off = [] as readonly string[],
} = {}) {
  let seed = 0;
  const app = await openComposition({
    content: createMemoryContentPort({ words: [word('w_one'), word('w_two')] }),
    edition: testEdition({ isFeatureEnabled: (feature) => !off.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
  });
  return { app, records, time };
}

/** Adds the word and gives its id. */
async function added(app: Awaited<ReturnType<typeof run>>['app'], over?: Partial<OwnWordDraft>) {
  const result = await app.ownWords.add(draft(over));
  if (!result.ok) throw new Error(result.reason);
  return result.word.ownWordId;
}

describe('Own Words', () => {
  it('refuse a word the Edition has, naming its Word, whenever Save comes, and keep nothing', async () => {
    const { app, records } = await run();
    const before = new Map(records);

    const result = await app.ownWords.add(draft({ text: ' One ' }));

    expect(result).toEqual({
      ok: false,
      reason: 'in-edition',
      word: { entryId: 'w_one', lemma: 'one' },
    });
    expect(app.ownWords.list).toEqual([]);
    expect(records).toEqual(before);
  });

  it('refuse a change to the text of a Word the Edition has, yet keep a change of its meaning alone', async () => {
    const { app } = await run();
    const id = await added(app);

    expect(await app.ownWords.edit(id, draft({ text: 'two' }))).toMatchObject({
      ok: false,
      reason: 'in-edition',
      word: { entryId: 'w_two' },
    });
    expect(app.ownWords.get(id)?.text).toBe('накастлик');
    expect(await app.ownWords.edit(id, draft({ meaning: 'Інше значення.' }))).toMatchObject({
      ok: true,
    });
  });

  it('keep a new word, Unknown and due tomorrow, for the next launch', async () => {
    const { app, records, time } = await run();
    await added(app);
    time.advance(1000);
    await added(app, { text: 'кавувати', partOfSpeech: 'verb' });

    const next = await run({ records, time });
    expect(next.app.ownWords.list).toMatchObject([
      { kind: 'ownWord', text: 'кавувати', partOfSpeech: 'verb' },
      { text: 'накастлик', meaning: 'Тумбочка біля ліжка.', shown: 'unknown', daysUntilReview: 1 },
    ]);
  });

  it('give an id no Entry has, and touch no Knowledge record an older app reads', async () => {
    const { app, records, time } = await run();
    const id = await added(app);
    time.advance(2 * DAY);
    await app.resume();

    expect(Object.values(ID_PREFIX).some((prefix) => id.startsWith(prefix))).toBe(false);
    expect(id).not.toContain('.');
    expect([...records.keys()].filter((key) => key.startsWith('knowledge.'))).toEqual([]);
    expect(app.ownWords.get(id)).toMatchObject({ shown: 'review', daysUntilReview: -1 });
    expect(app.progress.state.dueToday).toBe(0);
  });

  it('are written clean: trimmed, NFC, one apostrophe, one line', async () => {
    const { app } = await run();
    const id = await added(app, {
      text: "  м'и\u0306ч ",
      meaning: ' Перший\n\nрядок\u0000 \ud800',
    });
    const kept = app.ownWords.get(id);
    expect(kept?.text.normalize('NFC')).toBe(kept?.text);
    expect(kept?.text).toHaveLength(4);
    expect(kept?.meaning).toBe('Перший рядок');
  });

  it('refuse an empty or too long word or meaning, and the same word twice', async () => {
    const { app } = await run();
    const reason = async (over: Partial<OwnWordDraft>) => {
      const result = await app.ownWords.add(draft(over));
      return result.ok ? 'kept' : result.reason;
    };
    expect(await reason({ text: ' \n ' })).toBe('empty-text');
    expect(await reason({ meaning: '  ' })).toBe('empty-meaning');
    expect(await reason({ text: 'я'.repeat(61) })).toBe('text-too-long');
    expect(await reason({ meaning: 'я'.repeat(301) })).toBe('meaning-too-long');
    expect(await reason({})).toBe('kept');
    expect(await reason({ text: 'НАКАСТЛИК ' })).toBe('duplicate');
    expect(app.ownWords.list).toHaveLength(1);
  });

  it('keep the longest word far inside the limit of a Sync record', async () => {
    const { app, records } = await run();
    await added(app, { text: '𝒜'.repeat(60), meaning: '😀'.repeat(300) });
    for (const [key, text] of records) {
      if (key.startsWith('ownWord')) {
        expect(fitsSyncRecord({ key, value: JSON.parse(text) })).toBe(true);
        expect(text.length).toBeLessThan(2048);
      }
    }
  });

  it('are edited with their Review as it was, never into another word', async () => {
    const { app, time } = await run();
    const id = await added(app);
    await added(app, { text: 'тремпель' });
    time.advance(DAY);

    expect(await app.ownWords.edit(id, draft({ text: 'тремпель' }))).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(await app.ownWords.edit(id, draft({ text: 'Накастлик' }))).toMatchObject({ ok: true });
    expect(app.ownWords.get(id)).toMatchObject({ text: 'Накастлик', daysUntilReview: 0 });
  });

  it('come back from a delete exactly as they were, also in a composition opened since', async () => {
    const { app, records, time } = await run();
    const id = await added(app);
    await app.ownWords.mark(id, 'known');
    const before = new Map([...records].filter(([key]) => key.startsWith('ownWord')));

    const deleted = await app.ownWords.delete(id);
    expect(app.ownWords.list).toEqual([]);
    expect([...records.keys()].some((key) => key.startsWith('ownWord'))).toBe(false);

    if (deleted === undefined) throw new Error('Nothing was deleted.');
    const reopened = await run({ records, time });
    await reopened.app.ownWords.restore(deleted);
    expect(reopened.app.ownWords.list).toMatchObject([{ ownWordId: id, shown: 'known' }]);
    expect(new Map([...records].filter(([key]) => key.startsWith('ownWord')))).toEqual(before);
  });

  it('move through the Review steps, and count nothing for the Community Counters', async () => {
    const { app, records, time } = await run();
    const id = await added(app);
    time.advance(DAY);
    await app.resume();
    await app.ownWords.mark(id, 'known');

    expect(app.ownWords.get(id)).toMatchObject({ shown: 'known', daysUntilReview: 3 });
    expect(
      [...records.keys()].filter((key) => /^counters?\b/i.test(key) && key.includes(id)),
    ).toEqual([]);
  });

  it('are absent with the switch off, and kept', async () => {
    const { app, records, time } = await run();
    await added(app);
    const off = await run({ records, time, off: ['ownWords'] });
    expect(off.app.ownWords.list).toEqual([]);
    expect((await run({ records, time })).app.ownWords.list).toHaveLength(1);
  });
});
