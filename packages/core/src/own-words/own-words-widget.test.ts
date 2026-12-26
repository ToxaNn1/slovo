import { serializeWidgetSnapshot } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition } from '../index';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryContentPort } from '../testing';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { WIDGET_ALL_ENTRIES_LIMIT, WIDGET_OWN_WORDS_LIMIT } from '../widget/widget';

const strings = { ellipsis: '…', tipStandardForm: 'Так: {form}' };

const spotlight = {
  notificationBody: strings,
  spotlight: { collection: { one: '{count}', few: '{count}', many: '{count}', other: '{count}' } },
};

async function run(words = 2) {
  let seed = 0;
  const app = await openComposition({
    content: createMemoryContentPort({
      words: Array.from({ length: words }, (_, n) => word(`w_${String(n)}`)),
    }),
    edition: testEdition({ isFeatureEnabled: () => true }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: fakeClock('2026-10-19T09:00:00.000Z').clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
  });
  const snapshot = async () => {
    const built = await app.widget.snapshot(strings);
    if (built === undefined) throw new Error('No Widget Snapshot was built');
    return built;
  };
  const add = async (text: string) => {
    const added = await app.ownWords.add({
      text,
      meaning: 'Тумбочка біля ліжка.',
      partOfSpeech: 'noun',
    });
    if (!added.ok) throw new Error(added.reason);
    return added.word.ownWordId;
  };
  return { app, snapshot, add };
}

describe('Own Words on the widget', () => {
  it('stay out of the snapshot until the reader turns the widget on for them', async () => {
    const { snapshot, add } = await run();
    await add('накастлик');

    expect(JSON.stringify(await snapshot())).not.toContain('накастлик');
  });

  it('join the mode of all Entries as written, each once, in a snapshot the contracts take', async () => {
    const { app, snapshot, add } = await run();
    const id = await add('нака\u0301стлик');
    await app.ownWords.setPlace('widget', true);

    const built = await snapshot();

    expect(built.allEntries).toEqual(['w_0', 'w_1', id]);
    expect(built.entries.filter((entry) => entry.id === id)).toEqual([
      {
        kind: 'ownWord',
        id,
        headline: 'нака\u0301стлик',
        secondLine: 'Тумбочка біля ліжка.',
        voiceOver: 'накастлик, Тумбочка біля ліжка.',
      },
    ]);
    expect(serializeWidgetSnapshot(built)).toContain(id);
  });

  it('join no other mode, so a Collection shows its Entries alone', async () => {
    const { app, snapshot, add } = await run();
    const id = await add('накастлик');
    await app.ownWords.setPlace('widget', true);
    const made = await app.collections.create('Бабусині');
    if (!made.ok) throw new Error(made.reason);
    await app.collections.add(made.collection.id, id);
    await app.collections.add(made.collection.id, 'w_0');

    expect((await snapshot()).collections).toMatchObject([{ entryIds: ['w_0'] }]);
  });

  it('never enter Favorites, whatever the widget wishes', async () => {
    const { app, add } = await run();
    const id = await add('накастлик');
    await app.ownWords.setPlace('widget', true);

    await app.widget.applyWishes([
      { entryId: id, favorite: true, at: '2026-10-19T09:00:00.000Z' },
      { entryId: 'w_0', favorite: true, at: '2026-10-19T09:00:00.000Z' },
    ]);

    expect(app.favorites.list.map(({ entryId }) => entryId)).toEqual(['w_0']);
  });

  it('stay the same drawn ones when the app writes again in the same week', async () => {
    const { app, snapshot, add } = await run();
    for (let n = 0; n < WIDGET_OWN_WORDS_LIMIT + 20; n += 1) await add(`слово${String(n)}`);
    await app.ownWords.setPlace('widget', true);

    expect((await snapshot()).allEntries).toEqual((await snapshot()).allEntries);
  });

  it('leave with the switch and with the word', async () => {
    const { app, snapshot, add } = await run();
    const id = await add('накастлик');
    await add('бамбетель');
    await app.ownWords.setPlace('widget', true);

    await app.ownWords.delete(id);
    expect(JSON.stringify(await snapshot())).not.toContain('накастлик');
    expect(JSON.stringify(await snapshot())).toContain('бамбетель');

    await app.ownWords.setPlace('widget', false);
    expect(JSON.stringify(await snapshot())).not.toContain('бамбетель');
  });

  it('never leave the Entries fewer than 900 of the 1000 the widget has memory for', async () => {
    const { app, snapshot, add } = await run(1200);
    for (let n = 0; n < WIDGET_OWN_WORDS_LIMIT + 20; n += 1) await add(`слово${String(n)}`);
    await app.ownWords.setPlace('widget', true);

    const { allEntries, entries } = await snapshot();
    const own = allEntries.filter((id) => id.startsWith('own-'));

    expect(own).toHaveLength(WIDGET_OWN_WORDS_LIMIT);
    expect(allEntries).toHaveLength(WIDGET_ALL_ENTRIES_LIMIT);
    expect(entries).toHaveLength(WIDGET_ALL_ENTRIES_LIMIT);
  });

  it('never reach the Spotlight Snapshot', async () => {
    const { app, add } = await run();
    await add('накастлик');
    await app.ownWords.setPlace('widget', true);

    expect(app.ownWords.shownIn('widget')).toHaveLength(1);
    expect(JSON.stringify(await app.spotlight.snapshot(spotlight))).not.toContain('накастлик');
  });
});
