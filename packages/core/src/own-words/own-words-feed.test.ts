import { describe, expect, it } from 'vitest';

import { openComposition, type Composition } from '../index';
import { fakeClock, settle, testEdition, word } from '../test-support';
import { createMemoryContentPort } from '../testing';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const words = Array.from({ length: 80 }, (_, index) => word(`w_${String(index).padStart(3, '0')}`));

/** An app whose Feed holds Words, a Quick Question with `quickQuestion`, and this many Own Words. */
async function run({ own = 3, quickQuestion = false } = {}) {
  let seed = 0;
  const on = ['ownWords', 'xpLog', 'game', 'gameGuessWord', 'knowledge'];
  const app = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        on.includes(feature) || (quickQuestion && feature === 'quickQuestion'),
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: fakeClock('2026-10-14T08:00:00+03:00').clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
  });
  for (const letter of 'абвгґ'.slice(0, own)) {
    await app.ownWords.add({ text: `слово ${letter}`, meaning: 'Значення.', partOfSpeech: 'noun' });
  }
  return app;
}

/** Fills the Feed to `count` cards and gives the places of its Own Words. */
async function placesOf({ feed }: Composition, count: number): Promise<number[]> {
  while (feed.cards.length < count) if ((await feed.next()) === undefined) break;
  return feed.cards.flatMap(({ kind }, place) => (kind === 'own-word' ? [place] : []));
}
const ownIn = ({ feed }: Composition) =>
  feed.cards.flatMap((card) => (card.kind === 'own-word' ? [card.word] : []));

describe('Own Words in the Feed', () => {
  it('are in none of its cards until the reader turns them on', async () => {
    const app = await run();
    expect(await placesOf(app, 30)).toEqual([]);
  });

  it('come after every 10 cards of the Feed, each once a session', async () => {
    const app = await run({ own: 2 });
    await app.ownWords.setPlace('feed', true);

    expect(await placesOf(app, 45)).toEqual([10, 21]);
    expect(new Set(ownIn(app).map(({ text }) => text)).size).toBe(2);
  });

  it('never stand next to a Quick Question', async () => {
    const app = await run({ own: 5, quickQuestion: true });
    await app.mix.setQuickQuestionEvery(6);
    await app.ownWords.setPlace('feed', true);

    const places = await placesOf(app, 60);
    expect(places.length).toBeGreaterThan(2);
    const kinds = app.feed.cards.map(({ kind }) => kind);
    expect(kinds).toContain('quick-question');
    for (const place of places) expect(kinds[place - 1]).toBe('word');
  });

  it('leave at once when deleted or turned off, and follow an edit', async () => {
    const app = await run({ own: 2 });
    await app.ownWords.setPlace('feed', true);
    await placesOf(app, 25);
    const [first, second] = ownIn(app);
    if (first === undefined || second === undefined) throw new Error('No Own Word came');

    await app.ownWords.edit(first.ownWordId, {
      text: 'накастлик',
      meaning: 'Тумбочка.',
      partOfSpeech: 'noun',
    });
    await settle();
    expect(ownIn(app)[0]).toMatchObject({ text: 'накастлик', meaning: 'Тумбочка.' });

    await app.ownWords.delete(first.ownWordId);
    await settle();
    expect(ownIn(app).map(({ ownWordId }) => ownWordId)).toEqual([second.ownWordId]);

    await app.ownWords.setPlace('feed', false);
    await settle();
    expect(ownIn(app)).toEqual([]);
  });
});
