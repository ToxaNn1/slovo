import { describe, expect, it } from 'vitest';

import type { Category, Word } from '@slovo/contracts';

import { openComposition, type Composition, type CurrentGame, type FeatureSwitch } from '../index';
import type { ContentReadPort } from '../ports';
import type { GameMode } from './game-mode';
import { GAME_ROUNDS, createMemoryContentPort } from '../testing';
import { optionsOf, seededRandom, testEdition } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const nature: Category = { id: 'nature', displayName: 'Nature', description: 'N.', tone: 'loud' };

function word(id: string, outOfGame = false): Word {
  return {
    kind: 'word',
    id,
    lemma: id,
    stress: [0],
    partOfSpeech: 'noun',
    primaryDefinition: `The meaning of ${id}.`,
    extraDefinitions: [],
    examples: [{ text: `An example of ${id}s.`, author: 'An author' }],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'nature',
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame,
    retired: false,
  };
}

const ids = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => `w${String(from + index).padStart(2, '0')}`);
const words = [...ids(30).map((id) => word(id)), word('w_out', true)];

/** A Game Mode that asks for a Word's Lemma, its other options taken from every eligible Word. */
const lemmaMode: GameMode = {
  id: 'test-lemma',
  group: 'letters',
  entryKind: 'word',
  isOn: () => true,
  buildRound: ({ answer, eligible }) => {
    if (answer.kind !== 'word') return undefined;
    const others = eligible.filter((entry) => entry !== answer).slice(0, 3);
    if (others.length < 3) return undefined;
    const lemmas = [answer, ...others].map((entry) => (entry.kind === 'word' ? entry.lemma : ''));
    const option = (text: string) => ({ text, stressedVowels: [] });
    return {
      form: 'pick',
      prompt: answer.id,
      options: lemmas.map(option),
      keys: [answer.id, ...others.map(({ id }) => id)],
      correct: 0,
      sheet: { answer: option(answer.lemma), example: undefined },
    };
  },
};

/** The same mode with no Round limit, as «Виживання». */
const endless: GameMode = { ...lemmaMode, id: 'test-endless', roundLimit: 'none' };
/** The same mode with a time limit, as «На час». */
const timed: GameMode = { ...lemmaMode, id: 'test-timed', timeLimit: 60_000, lives: 'none' };
/** The same mode, which asks only once it is told of the Entries out of the Mix, as «Синоніми» reads them. */
const knowing: GameMode = {
  ...lemmaMode,
  id: 'test-knowing',
  buildRound: (input) => (input.live === undefined ? undefined : lemmaMode.buildRound(input)),
};

async function run({
  off = [],
  records = new Map<string, string>(),
  gameModes = [lemmaMode, endless, timed],
  content = createMemoryContentPort({ categories: [nature], words }),
}: {
  off?: readonly FeatureSwitch[];
  records?: Map<string, string>;
  gameModes?: readonly GameMode[];
  content?: ContentReadPort;
} = {}): Promise<Composition> {
  const on: readonly FeatureSwitch[] = ['game', 'knowledge', 'xpLog', 'listGame'];
  return openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) => on.includes(feature) && !off.includes(feature),
      userSettingDefaults: { mix: { categoryIds: ['nature'], kinds: { correction: false } } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: { now: () => new Date('2026-10-11T09:00:00+03:00'), timeZone: () => 'Europe/Kyiv' },
    random: seededRandom(7),
    gameModes,
  });
}

function current(app: Composition): CurrentGame {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  return game;
}

/** Plays the Game to its end, right in every Round; the prompts asked, in order. */
async function playRight(app: Composition): Promise<string[]> {
  const prompts: string[] = [];
  while (current(app).status === 'playing') {
    prompts.push(current(app).round.prompt);
    void app.game.answer({ form: 'pick', option: 0 });
    await app.game.next();
  }
  return prompts;
}

describe('a List Game', () => {
  it('is offered in the modes with a Round limit and no time limit, from 5 askable Entries', async () => {
    const app = await run();

    expect(await app.game.listModes(ids(5))).toEqual(['test-lemma']);
    expect(await app.game.listModes(ids(4))).toEqual([]);
    // An Entry kept out of the games, or none at all, is not askable.
    expect(await app.game.listModes([...ids(4), 'w_out', 'nothing'])).toEqual([]);
  });

  it('says at once whether any mode can start it, as the modes offered say', async () => {
    const app = await run();
    for (const id of [...ids(5), 'w_out']) await app.favorites.toggle(id);
    await app.game.listModes(ids(5));

    expect(app.game.canStartList(ids(5))).toBe(true);
    expect(app.game.canStartList([...ids(4), 'w_out', 'nothing'])).toBe(false);
    await app.hiddenEntries.hide('w00');
    expect(app.game.canStartList(ids(5))).toBe(false);
  });

  it('is told of no mode at once while the Language Pack still reads, but of a list too short', async () => {
    const content = createMemoryContentPort({ categories: [nature], words });
    const app = await run({
      content: { ...content, listWords: () => new Promise(() => undefined) },
    });
    for (const id of ids(5)) await app.favorites.toggle(id);

    expect(app.game.canStartList(ids(5))).toBeUndefined();
    expect(app.game.canStartList(ids(4))).toBe(false);
  });

  it('counts what a list can ask with every live Entry at hand', async () => {
    const app = await run({ gameModes: [knowing] });

    expect(await app.game.listModes(ids(5))).toEqual(['test-knowing']);
  });

  it('is offered nowhere with its Feature Switch off', async () => {
    const app = await run({ off: ['listGame'] });

    expect(await app.game.listModes(ids(10))).toEqual([]);
    expect(app.game.canStartList(ids(10))).toBe(false);
    await app.game.startList('test-lemma', ids(10));
    expect(app.game.state.current).toBeUndefined();
  });

  it('asks each Entry of the list once, as many Rounds as it has, its options from every eligible Word', async () => {
    const app = await run();
    const list = ids(7, 20);

    await app.game.startList('test-lemma', list);
    expect(current(app)).toMatchObject({ roundLimit: 7, list });
    const options = new Set(optionsOf(current(app).round).map(({ text }) => text));
    const prompts = await playRight(app);

    expect([...prompts].sort()).toEqual(list);
    expect(current(app)).toMatchObject({ status: 'won', roundsPassed: 7 });
    expect([...options].some((text) => !list.includes(text))).toBe(true);
  });

  it('has 15 Rounds at most', async () => {
    const app = await run();

    await app.game.startList('test-lemma', ids(25));
    const prompts = await playRight(app);

    expect(prompts).toHaveLength(GAME_ROUNDS);
    expect(new Set(prompts).size).toBe(GAME_ROUNDS);
  });

  it('starts nothing under 5 askable Entries, or in a mode without a Round limit', async () => {
    const app = await run();

    await app.game.startList('test-lemma', ids(4));
    await app.game.startList('test-endless', ids(10));
    await app.game.startList('test-timed', ids(10));

    expect(app.game.state.current).toBeUndefined();
  });

  it('keeps no Best result and earns only the XP of its right Rounds', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    await app.game.startList('test-lemma', ids(5));
    await playRight(app);

    expect(current(app).end).toMatchObject({ right: 5, xp: 5, newBest: false });
    expect(app.game.state.bestResults).toEqual({});
    expect(app.game.state.modes.find(({ modeId }) => modeId === 'test-lemma')).not.toHaveProperty(
      'best',
    );
    expect(app.xpLog.state.total).toBe(5);
  });

  it('leaves a hub Game as it was: its Best result and finish XP', async () => {
    const app = await run();

    await app.game.start('test-lemma');
    await playRight(app);

    expect(app.game.state.bestResults).toEqual({ 'test-lemma': GAME_ROUNDS });
    expect(current(app)).not.toHaveProperty('list');
    expect(current(app).end?.xp).toBeGreaterThan(GAME_ROUNDS);
  });
});
