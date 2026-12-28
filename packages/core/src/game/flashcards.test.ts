import { describe, expect, it } from 'vitest';

import type { Category, Idiom, Word } from '@slovo/contracts';

import { openComposition, type Composition, type FeatureSwitch } from '../index';
import { createMemoryContentPort } from '../testing';
import { idiom, seededRandom, testEdition } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

const nature: Category = { id: 'nature', displayName: 'Nature', description: 'N.', tone: 'loud' };

function word(id: string): Word {
  return {
    kind: 'word',
    id,
    lemma: id,
    stress: [0],
    partOfSpeech: 'noun',
    primaryDefinition: `The meaning of ${id}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'nature',
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

const ids = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => `w${String(from + index).padStart(2, '0')}`);
const anIdiom: Idiom = idiom('i_one');

/** History records of the Entries, as the Feed would have kept them. */
const historyOf = (entryIds: readonly string[]) =>
  new Map(
    entryIds.flatMap((id, index) => [
      ...userStateRecords.history.record(id).change({
        seenAt: new Date(Date.UTC(2026, 9, 1, 9, index)).toISOString(),
        wordOfTheDay: false,
      }),
    ]) as [string, string][],
  );

/** Keeps the Entries in Favorites, as every list «Грати» stands over is kept. */
async function keep(app: Composition, entryIds: readonly string[]) {
  for (const id of entryIds) await app.favorites.toggle(id);
}

async function run({
  count = 30,
  off = [],
  records = new Map<string, string>(),
}: {
  count?: number;
  off?: readonly FeatureSwitch[];
  records?: Map<string, string>;
} = {}): Promise<Composition> {
  const on: readonly FeatureSwitch[] = ['game', 'knowledge', 'flashcards', 'idioms'];
  return openComposition({
    content: createMemoryContentPort({
      categories: [nature],
      words: ids(count).map(word),
      idioms: [anIdiom],
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) => on.includes(feature) && !off.includes(feature),
      userSettingDefaults: { mix: { categoryIds: ['nature'], kinds: { correction: false } } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: { now: () => new Date('2026-10-11T09:00:00+03:00'), timeZone: () => 'Europe/Kyiv' },
    random: seededRandom(7),
  });
}

/** The ids of the deck's cards, in order. */
function cardsOf(app: Composition): string[] {
  const deck = app.flashcards.state;
  if (deck === undefined) throw new Error('No Flashcards');
  return deck.cards.map(({ id }) => id);
}

/** Flips each card and swipes it the way `known` says, to the end. */
async function swipeAll(app: Composition, known: (id: string) => boolean): Promise<void> {
  for (let deck = app.flashcards.state; deck?.status === 'playing'; deck = app.flashcards.state) {
    const card = deck.cards[deck.at];
    if (card === undefined) throw new Error('No card');
    app.flashcards.flip();
    await app.flashcards.answer(known(card.id) ? 'known' : 'unknown');
  }
}

describe('Flashcards', () => {
  it('deal 15 Words from History when it has 15 Eligible Words', async () => {
    const met = ids(16, 10);
    const app = await run({ records: historyOf([...met, anIdiom.id]) });

    await app.flashcards.start();

    expect(cardsOf(app)).toHaveLength(15);
    expect(cardsOf(app).every((id) => met.includes(id))).toBe(true);
  });

  it('deal 15 of every Eligible Word when History has fewer', async () => {
    const app = await run({ records: historyOf(ids(3)) });

    await app.flashcards.start();

    expect(new Set(cardsOf(app)).size).toBe(15);
    expect(cardsOf(app).some((id) => !ids(3).includes(id))).toBe(true);
  });

  it('deal only the Eligible Words of a list, Words alone', async () => {
    const app = await run();
    const list = [...ids(6), anIdiom.id, 'gone'];
    await keep(app, list);

    expect(app.flashcards.canStartOf(list)).toBe(true);
    await app.flashcards.start(list);

    expect([...cardsOf(app)].sort()).toEqual(ids(6));
  });

  it('count a list at once, without the Words hidden, out of the Rarity Range or twice in it', async () => {
    const app = await run();
    await keep(app, ids(5));
    expect(app.flashcards.canStartOf([...ids(4), 'w00'])).toBe(false);
    expect(app.flashcards.canStartOf(ids(5))).toBe(true);

    await app.hiddenEntries.hide('w00');
    expect(app.flashcards.canStartOf(ids(5))).toBe(false);
    await app.hiddenEntries.restore('w00');
    expect(app.flashcards.canStartOf(ids(5))).toBe(true);
  });

  it('start from no fewer than 5 Words, nor with their Feature Switch off', async () => {
    const few = await run({ count: 4 });
    expect(await few.flashcards.canStart()).toBe(false);
    await few.flashcards.start();
    expect(few.flashcards.state).toBeUndefined();

    const app = await run();
    await keep(app, [...ids(4), anIdiom.id]);
    expect(app.flashcards.canStartOf([...ids(4), anIdiom.id])).toBe(false);

    const off = await run({ off: ['flashcards'] });
    expect(await off.flashcards.canStart()).toBe(false);
    await keep(off, ids(6));
    expect(off.flashcards.canStartOf(ids(6))).toBe(false);
    await off.flashcards.start();
    expect(off.flashcards.state).toBeUndefined();
  });

  it('take «Знаю» before a card is flipped, up to the end of the deal', async () => {
    const app = await run();
    await app.flashcards.start(ids(5));
    const [first] = cardsOf(app);

    await app.flashcards.answer('known');

    expect(app.flashcards.state).toMatchObject({ status: 'playing', at: 1, flipped: false });
    expect(app.knowledge.state.shown.get(first ?? '')).toBe('known');

    for (let card = 1; card < 5; card += 1) await app.flashcards.answer('known');
    expect(app.flashcards.state).toMatchObject({ status: 'over', unknown: [] });
    expect(app.flashcards.state?.known.map(({ id }) => id)).toEqual(cardsOf(app));
  });

  it('take no «Не знаю» before a card is flipped', async () => {
    const app = await run();
    await app.flashcards.start(ids(5));
    const [first] = cardsOf(app);

    await app.flashcards.answer('unknown');

    expect(app.flashcards.state).toMatchObject({ at: 0, flipped: false });
    expect(app.knowledge.state.shown.get(first ?? '')).toBeUndefined();
  });

  it('write the Knowledge Mark of each answer at once, as a Feed swipe does, and turn to the next card', async () => {
    const app = await run();
    await app.flashcards.start(ids(5));
    const [first, second] = cardsOf(app);

    app.flashcards.flip();
    expect(app.flashcards.state).toMatchObject({ at: 0, flipped: true });
    await app.flashcards.answer('known');
    app.flashcards.flip();
    await app.flashcards.answer('unknown');

    expect(app.knowledge.state.shown.get(first ?? '')).toBe('known');
    expect(app.knowledge.state.shown.get(second ?? '')).toBe('unknown');
    expect(app.flashcards.state).toMatchObject({ at: 2, flipped: false });
    // Leaving midway keeps them.
    app.flashcards.leave();
    expect(app.flashcards.state).toBeUndefined();
    expect(app.knowledge.state.shown.get(first ?? '')).toBe('known');
  });

  it('end with the Words known and unknown, and deal the unknown again', async () => {
    const app = await run();
    const unknown = ids(2, 3);
    await app.flashcards.start(ids(5));

    await swipeAll(app, (id) => !unknown.includes(id));

    const over = app.flashcards.state;
    expect(over?.status).toBe('over');
    expect(over?.known.map(({ id }) => id).sort()).toEqual(ids(3));
    expect(over?.unknown.map(({ id }) => id).sort()).toEqual(unknown);

    app.flashcards.again();
    expect(app.flashcards.state).toMatchObject({ status: 'playing', at: 0, flipped: false });
    expect([...cardsOf(app)].sort()).toEqual(unknown);
  });

  it('deal nothing again when every Word was known', async () => {
    const app = await run();
    await app.flashcards.start(ids(5));
    await swipeAll(app, () => true);

    app.flashcards.again();

    expect(app.flashcards.state).toMatchObject({ status: 'over', unknown: [] });
  });
});
