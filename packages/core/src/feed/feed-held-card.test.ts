import type { Category } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition, type Composition, type FeedCard } from '../index';
import { createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const categories: readonly Category[] = ['nature', 'speech'].map((id) => ({
  id,
  displayName: id,
  description: id,
  tone: 'loud',
}));
const words = categories.flatMap(({ id }) =>
  Array.from({ length: 5 }, (_, index) => word(`w_${id}${String(index)}`, { categoryId: id })),
);

/** The Category of the Word a card shows. */
const categoryOf = (card: FeedCard | undefined) =>
  card?.kind === 'word' ? card.model.categoryId : undefined;

/** One app run whose reader is on the card at `position`, reached by swiping, and that card. */
async function reading(position: number) {
  const time = fakeClock();
  const app = await openComposition({
    content: createMemoryContentPort({ categories: [...categories], words }),
    edition: testEdition({
      isFeatureEnabled: () => false,
      userSettingDefaults: { mix: { categoryIds: categories.map(({ id }) => id) } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: time.clock,
    random: { next: () => 0.25 },
  });
  for (let page = 0; page <= position; page += 1) await app.feed.show(page);
  const card = app.feed.cards[position];
  const categoryId = categoryOf(card);
  if (card?.kind !== 'word' || categoryId === undefined) throw new Error('No Word there');
  return { app, time, wordId: card.entryId, categoryId };
}

/** Puts the Category in the Mix or takes it out from the back of the Word's card. */
const fromCard = (app: Composition, wordId: string, categoryId: string, inMix: boolean) =>
  app.feed.holdCard(wordId, () => app.chosenMix.chooseCategory('word', categoryId, inMix));

const readerWord = ({ feed }: Composition) => feed.cards[feed.position]?.entryId;
const shownIds = ({ feed }: Composition) => feed.cards.map((card) => card.entryId);

describe('a card whose Category the reader takes out of the Mix from it', () => {
  it.each([
    ["today's Word of the Day", 0],
    ['any other Word', 2],
  ])('stays under the reader, and no card ahead is of that Category: %s', async (_, position) => {
    const { app, wordId, categoryId } = await reading(position);

    await fromCard(app, wordId, categoryId, false);

    expect(app.mix.state.categoryIds).not.toContain(categoryId);
    expect(readerWord(app)).toBe(wordId);
    const ahead = app.feed.cards.slice(app.feed.position + 1);
    expect(ahead.length).toBeGreaterThan(0);
    expect(ahead.map(categoryOf)).not.toContain(categoryId);
  });

  it('stays through the app leaving the screen and coming back, and another change of the Mix', async () => {
    const { app, wordId, categoryId } = await reading(2);
    await fromCard(app, wordId, categoryId, false);

    await app.feed.show(undefined);
    await app.rarityRange.set({ from: 1, to: 4 });
    await app.feed.show(app.feed.position);

    expect(readerWord(app)).toBe(wordId);
  });

  it('leaves once the reader moves to another card, which stays under them', async () => {
    const { app, wordId, categoryId } = await reading(2);
    await fromCard(app, wordId, categoryId, false);
    const next = app.feed.cards[app.feed.position + 1]?.entryId;

    await app.feed.show(app.feed.position + 1);

    expect(readerWord(app)).toBe(next);
    expect(shownIds(app)).not.toContain(wordId);
  });

  it("gives today's Word of the Day over to its stand-in, the next card", async () => {
    const { app, wordId, categoryId } = await reading(0);
    await fromCard(app, wordId, categoryId, false);
    const standIn = (await app.feed.wordOfTheDay())?.wordId;

    await app.feed.show(app.feed.position + 1);

    expect(standIn).not.toBe(wordId);
    expect(readerWord(app)).toBe(standIn);
    expect(shownIds(app)).not.toContain(wordId);
  });

  it("gives way to the stand-in when the reader lands on today's Word of the Day", async () => {
    const { app, wordId, categoryId } = await reading(0);
    await fromCard(app, wordId, categoryId, false);
    await app.feed.show(undefined);

    await app.feed.show(app.feed.landOnWordOfTheDay());

    expect(readerWord(app)).toBe((await app.feed.wordOfTheDay())?.wordId);
    expect(shownIds(app)).not.toContain(wordId);
  });

  it.each([0, 2])('changes nothing once put back from it, card %i', async (position) => {
    const { app, wordId, categoryId } = await reading(position);
    const before = shownIds(app);
    await fromCard(app, wordId, categoryId, false);

    await fromCard(app, wordId, categoryId, true);

    expect(readerWord(app)).toBe(wordId);
    expect(shownIds(app)).toEqual(expect.arrayContaining(before));
    // Held no more: a change made elsewhere takes the card away again.
    await app.hide({ kind: 'category', categoryId });
    expect(readerWord(app)).not.toBe(wordId);
    expect(shownIds(app)).not.toContain(wordId);
  });

  it('is held no more once its Category came back from elsewhere', async () => {
    const { app, wordId, categoryId } = await reading(2);
    await fromCard(app, wordId, categoryId, false);
    await app.mix.putBack(categoryId, 'word');

    await app.mix.takeOut(categoryId, 'word');

    expect(shownIds(app)).not.toContain(wordId);
  });

  it.each([0, 2])('leaves at once when the reader hides its Word, card %i', async (position) => {
    const { app, wordId, categoryId } = await reading(position);
    await fromCard(app, wordId, categoryId, false);

    await app.hide({ kind: 'entry', entryId: wordId });

    expect(readerWord(app)).not.toBe(wordId);
    expect(shownIds(app)).not.toContain(wordId);
  });

  it('is not held when the change comes from a card outside the Feed', async () => {
    const { app, wordId, categoryId } = await reading(2);
    await app.feed.show(undefined);

    await fromCard(app, wordId, categoryId, false);

    expect(shownIds(app)).not.toContain(wordId);
  });
});
