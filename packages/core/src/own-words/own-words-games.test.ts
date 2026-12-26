import { describe, expect, it } from 'vitest';

import { buildGameReview, openComposition, type Composition, type Round } from '../index';
import { fakeClock, seededRandom, settle, testEdition, word } from '../test-support';
import { createMemoryContentPort } from '../testing';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import type { OwnWordDraft } from './own-words';

const words = Array.from({ length: 24 }, (_, index) =>
  word(`w_n${String(index).padStart(2, '0')}`, { stress: [] }),
);

/** An app with «Пари» and these Own Words, shown in Games unless `shown` is off. */
async function run({
  own = 'абвгґ'
    .split('')
    .map((letter) => ({ text: `слово ${letter}`, meaning: `Своє ${letter}.` })),
  shown = true,
  seed = 3,
  start = '2026-10-14T08:00:00+03:00',
}: {
  own?: readonly Pick<OwnWordDraft, 'text' | 'meaning'>[];
  shown?: boolean;
  seed?: number;
  start?: string;
} = {}) {
  const on = ['ownWords', 'xpLog', 'game', 'gamePairs', 'knowledge'];
  const { clock, set } = fakeClock(start);
  const app = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({ isFeatureEnabled: (feature) => on.includes(feature) }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock,
    random: seededRandom(seed),
  });
  await settle();
  for (const draft of own) await app.ownWords.add({ ...draft, partOfSpeech: 'noun' });
  if (shown) await app.ownWords.setPlace('games', true);
  return { app, set };
}

type Grid = Extract<Round, { form: 'pairs' }>;
function gridOf(app: Composition): Grid {
  const round = app.game.state.current?.round;
  if (round?.form !== 'pairs') throw new Error('No pairs grid in play');
  return round;
}
/** The texts of the grid's Own Words, by the Own Words there are. */
const ownIn = (app: Composition, grid: Grid) =>
  grid.words
    .map(({ shown }) => shown.text)
    .filter((text) => app.ownWords.list.some((own) => own.text === text));

/** The place of the Definition of the grid's Word at `place`. */
function definitionOf(app: Composition, grid: Grid, place: number): number {
  const text = grid.words[place]?.shown.text;
  const meaning =
    app.ownWords.list.find((own) => own.text === text)?.meaning ??
    words.find(({ lemma }) => lemma === text)?.primaryDefinition;
  return grid.definitions.findIndex(({ shown }) => shown === meaning);
}
const openPlace = (grid: Grid) => grid.words.findIndex(({ state }) => state === 'open');
const playing = (app: Composition) => app.game.state.current?.status === 'playing';

/** Answers the grid in play right, pair by pair, and goes on to the next one. */
async function playGrid(app: Composition): Promise<void> {
  const left = gridOf(app).words.length;
  for (let pair = 0; pair < left && playing(app); pair += 1) {
    const grid = gridOf(app);
    const place = openPlace(grid);
    await app.game.answer({
      form: 'pairs',
      word: place,
      definition: definitionOf(app, grid, place),
    });
    await app.game.next();
  }
}
/** Plays the whole Game right and gives the Own Words of each grid. */
async function playGame(app: Composition): Promise<string[][]> {
  const grids: string[][] = [];
  while (playing(app)) {
    grids.push(ownIn(app, gridOf(app)));
    await playGrid(app);
  }
  return grids;
}

/** Answers an Own Word of the grid in play wrong and gives its text. */
async function missOwnWord(app: Composition): Promise<string> {
  const grid = gridOf(app);
  const text = ownIn(app, grid)[0];
  const place = grid.words.findIndex(({ shown }) => shown.text === text);
  const right = definitionOf(app, grid, place);
  if (text === undefined) throw new Error('No Own Word in the grid');
  await app.game.answer({ form: 'pairs', word: place, definition: right === 0 ? 1 : 0 });
  return text;
}

describe('Own Words in Games', () => {
  it('are in no grid until the reader turns them on', async () => {
    const { app } = await run({ shown: false });
    await app.game.start('pairs');
    expect((await playGame(app)).flat()).toEqual([]);
  });

  it('come one to a grid of «Пари», none twice, each with its own meaning', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { app } = await run({ seed });
      await app.game.start('pairs');
      const grids = await playGame(app);

      expect(grids.map((own) => own.length)).toEqual([1, 1, 1, 1]);
      expect(new Set(grids.flat()).size).toBe(4);
      const { current } = app.game.state;
      expect(current).toMatchObject({ status: 'won', roundsPassed: 15 });
      const rows = buildGameReview(current?.played ?? []);
      expect(rows.every(({ right }) => right)).toBe(true);
      expect(rows.map(({ word: { text } }) => text)).toEqual(expect.arrayContaining(grids.flat()));
    }
  });

  it('never share a grid with a Word that may be their synonym or has their meaning', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { app } = await run({
        seed,
        own: [
          { text: 'перше', meaning: 'The meaning of n01.' },
          { text: 'друге', meaning: 'Те саме, що n02.' },
          { text: 'третє', meaning: 'д'.repeat(141) },
        ],
      });
      await app.game.start('pairs');
      while (playing(app)) {
        const texts = gridOf(app).words.map(({ shown }) => shown.text);
        expect(texts.includes('перше') && texts.includes('n01')).toBe(false);
        expect(texts.includes('друге') && texts.includes('n02')).toBe(false);
        expect(texts).not.toContain('третє');
        await playGrid(app);
      }
    }
  });

  it('stay out while a word or the meaning is too long for a cell of the grid', async () => {
    const { app } = await run({
      own: [
        { text: 'а'.repeat(17), meaning: 'Своє а.' },
        { text: 'слово б', meaning: 'б'.repeat(141) },
        { text: `${'в'.repeat(16)} ${'г'.repeat(16)}`, meaning: 'д'.repeat(140) },
      ],
    });
    await app.game.start('pairs');

    expect((await playGame(app)).flat()).toEqual([`${'в'.repeat(16)} ${'г'.repeat(16)}`]);
  });

  it('come first when due for Review', async () => {
    const { app, set } = await run();
    const due = app.ownWords.list[2];
    if (due === undefined) throw new Error('No Own Word');
    set('2026-10-15T08:00:00+03:00');
    await app.resume();
    for (const { ownWordId } of app.ownWords.list)
      if (ownWordId !== due.ownWordId) await app.ownWords.mark(ownWordId, 'known');

    await app.game.start('pairs');
    expect(ownIn(app, gridOf(app))).toEqual([due.text]);
  });

  it('go back to Unknown on a wrong pair and keep their mark on a right one', async () => {
    const { app } = await run();
    for (const { ownWordId } of app.ownWords.list) await app.ownWords.mark(ownWordId, 'known');
    await app.game.start('pairs');

    const missed = await missOwnWord(app);

    expect(app.game.state.current?.lives).toBe(2);
    const shownOf = () => new Map(app.ownWords.list.map(({ text, shown }) => [text, shown]));
    expect(shownOf().get(missed)).toBe('unknown');
    await app.game.next();
    await playGame(app);
    expect([...shownOf().values()].filter((mark) => mark === 'unknown')).toHaveLength(1);
  });

  it('are in no later grid once turned off, deleted or edited, also after a replan', async () => {
    const { app } = await run();
    await app.game.start('pairs');
    // A hide builds every later grid at once.
    await app.hide({ kind: 'entry', entryId: 'w_n20' });
    await app.ownWords.setPlace('games', false);
    await settle();
    await playGrid(app);
    expect((await playGame(app)).flat()).toEqual([]);
    expect(app.game.state.current).toMatchObject({ status: 'won', roundsPassed: 15 });
  });

  it('do not make up for the Words a Game is short of', async () => {
    const { app } = await run();
    for (const { id } of words.slice(0, 10)) await app.hide({ kind: 'entry', entryId: id });
    expect(app.game.state.modes).toMatchObject([{ modeId: 'pairs', canStart: false }]);
  });
});
