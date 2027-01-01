import { describe, expect, it, vi } from 'vitest';

import {
  createGameHubPick,
  FLASHCARDS_ROW,
  openComposition,
  type Composition,
  type FeatureSwitch,
  type GameHubPick,
} from '../index';
import { createMemoryContentPort, guessWord, type GameMode } from '../testing';
import { correction, seededRandom, settle, testEdition, word } from '../test-support';
import { openTrackedUserState } from '../user-state/tracked-user-state';
import { createMemoryUserStatePort } from '../user-state/user-state';
import { syncs } from '../user-state-schema';

const clock = { now: () => new Date('2026-10-26T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };
// Lemmas of more than one vowel, so «Наголос» has what to ask.
const ids = Array.from('abcdefghijklmno', (letter) => `w_kalyna${letter}`);
const content = createMemoryContentPort({
  categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
  words: ids.map((id) => word(id, { stress: [1] })),
  // Too few for a Game of Corrections.
  corrections: [correction('c_one')],
});

/** The Core's Game Modes off in these tests; «Вгадай слово», «Виправлення», «Наголос» and «На час» stay on, in that order. */
const OFF: readonly FeatureSwitch[] = [
  'gamePairs',
  'gameIdiomMeaning',
  'gameAnagram',
  'gameByLetters',
  'gameTypeWord',
  'gameOrigin',
  'gameAnglicism',
  'gameWordDefinition',
  'gameSynonyms',
  'gameFillGap',
  'gameBuildIdiom',
  'gameSurvival',
];

/** A phone whose records outlive its app runs; its writes fail while `full`. */
function phone() {
  const records = new Map<string, string>();
  const memory = createMemoryUserStatePort(records);
  const disk = { full: false };
  const reportError = vi.fn();
  const launch = async ({
    off = [],
    gameModes = [],
    gameHubPick = createGameHubPick(),
  }: {
    off?: readonly FeatureSwitch[];
    gameModes?: readonly GameMode[];
    /** The app run's, for a composition that reopens in it; else one of its own. */
    gameHubPick?: GameHubPick;
  } = {}): Promise<Composition> => {
    const app = await openComposition({
      content,
      edition: testEdition({
        isFeatureEnabled: (feature) => !OFF.includes(feature) && !off.includes(feature),
        userSettingDefaults: { mix: { categoryIds: ['test'] } },
        languageTraits: { stress: { marked: true, vowels: ['a', 'y', 'e', 'i', 'o'] } },
      }),
      userState: await openTrackedUserState({
        port: {
          ...memory,
          write: (changes) =>
            disk.full ? Promise.reject(new Error('disk is full')) : memory.write(changes),
        },
        clock,
      }),
      clock,
      random: seededRandom(7),
      gameModes,
      reportError,
      gameHubPick,
    });
    // The offers are planned in the background.
    await settle();
    return app;
  };
  return { records, disk, reportError, launch };
}

/** Hides Words until this many are left. */
async function leaveWords(app: Composition, count: number): Promise<void> {
  for (const id of ids.slice(count)) await app.hiddenEntries.hide(id);
  await settle();
}

const play = (app: Composition, row: string, rules = false) => app.gameHub.play(row, { rules });

describe('the row chosen on the Game hub', () => {
  it('is the first mode that can start, before the reader chooses one', async () => {
    const app = await phone().launch({ off: ['gameGuessWord'] });

    expect(app.gameHub.state).toMatchObject({ chosen: 'stress', picked: false });
  });

  it('is the first on offer while none can start, and none on an empty hub', async () => {
    const stuck = await phone().launch({
      off: ['gameGuessWord', 'gameStress', 'gameTimed'],
    });
    expect(stuck.gameHub.state.chosen).toBe('correction');

    const empty = await phone().launch({ off: ['game'] });
    expect(empty.gameHub.state.chosen).toBeUndefined();
  });

  it('is the one the reader chooses, told at once, even one that cannot start', async () => {
    const app = await phone().launch();
    const told = vi.fn();
    app.gameHub.subscribe(told);

    const kept = app.gameHub.choose('correction');

    expect(app.gameHub.state).toMatchObject({ chosen: 'correction', picked: true });
    expect(told).toHaveBeenCalledTimes(1);
    await kept;
  });

  it('stays the one chosen on this visit when the composition reopens in the app run, even one that cannot start', async () => {
    const device = phone();
    const gameHubPick = createGameHubPick();
    const old = await device.launch({ gameHubPick });
    await old.gameHub.choose('correction');

    const app = await device.launch({ gameHubPick });

    expect(app.gameHub.state).toMatchObject({ chosen: 'correction', picked: true });
  });

  it('opens the next app run while it can start, as a choice of an earlier visit', async () => {
    const device = phone();
    await (await device.launch()).gameHub.choose('timed');

    const app = await device.launch();
    expect(app.gameHub.state).toMatchObject({ chosen: 'timed', picked: false });

    const without = await device.launch({ off: ['gameTimed'] });
    expect(without.gameHub.state.chosen).toBe('guess-word');
  });

  it('gives way in the next app run to the first that can start, when it cannot', async () => {
    const device = phone();
    await (await device.launch()).gameHub.choose('correction');

    expect((await device.launch()).gameHub.state.chosen).toBe('guess-word');
  });

  it('stays after its Game, which ends the visit it was chosen on', async () => {
    const app = await phone().launch();
    await app.gameHub.choose('stress');
    await play(app, 'stress');
    app.game.leave();

    expect(app.gameHub.state).toMatchObject({ chosen: 'stress', picked: false });
  });

  it('stays picked through a List Game, which plays over its list in Saved', async () => {
    const app = await phone().launch();
    for (const id of ids) await app.favorites.toggle(id);
    await app.gameHub.choose('correction');
    await app.game.startList('guess-word', ids);
    expect(app.game.state.current?.list).toEqual(ids);

    expect(app.gameHub.state).toMatchObject({ chosen: 'correction', picked: true });
  });

  it('is Flashcards too, kept until they are counted and too few', async () => {
    const device = phone();
    const before = await device.launch();
    await before.gameHub.choose(FLASHCARDS_ROW);
    await leaveWords(before, 4);

    const app = await device.launch();
    expect(app.gameHub.state.chosen).toBe(FLASHCARDS_ROW);
    app.gameHub.subscribe(() => undefined);
    await settle();
    expect(app.gameHub.state.flashcards).toEqual({ canStart: false });
    expect(app.gameHub.state.chosen).not.toBe(FLASHCARDS_ROW);

    await app.hiddenEntries.restore('w_kalynao');
    await settle();
    expect(app.gameHub.state.flashcards).toEqual({ canStart: true });
    expect(app.gameHub.state.chosen).toBe(FLASHCARDS_ROW);
  });

  it('is never Flashcards with their Feature Switch off', async () => {
    const device = phone();
    await (await device.launch()).gameHub.choose(FLASHCARDS_ROW);

    const app = await device.launch({ off: ['flashcards'] });
    expect(app.gameHub.state.flashcards).toBeUndefined();
    expect(app.gameHub.state.chosen).toBe('guess-word');
  });

  it('lasts the app run when the device cannot keep it, and the call rejects', async () => {
    const device = phone();
    const app = await device.launch();
    device.disk.full = true;

    await expect(app.gameHub.choose('stress')).rejects.toThrow('disk is full');
    await play(app, 'stress');
    app.game.leave();
    expect(app.gameHub.state.chosen).toBe('stress');
  });

  it('lasts past a change made outside when the device could not keep it', async () => {
    const device = phone();
    const app = await device.launch();
    device.disk.full = true;
    await expect(app.gameHub.choose('stress')).rejects.toThrow('disk is full');
    await play(app, 'stress');
    app.game.leave();

    await app.changedOutside();

    expect(app.gameHub.state.chosen).toBe('stress');
  });
});

describe('«Грати» on the Game hub', () => {
  it('starts a Game of the mode', async () => {
    const app = await phone().launch();

    expect(await play(app, 'stress')).toEqual({ kind: 'started' });
    expect(app.game.state.current?.modeId).toBe('stress');
  });

  it('answers with the rules before the first Game on the device alone, until they are read', async () => {
    const device = phone();
    const app = await device.launch();

    expect(await play(app, 'timed', true)).toEqual({ kind: 'rules' });
    expect(await play(app, 'timed', true)).toEqual({ kind: 'rules' });
    expect(app.game.state.current).toBeUndefined();

    await app.gameHub.seeRules('timed');
    expect(app.gameHub.state.rulesSeen.has('timed')).toBe(true);
    expect(await play(app, 'timed', true)).toEqual({ kind: 'started' });

    const later = await device.launch();
    expect(await play(later, 'timed', true)).toEqual({ kind: 'started' });
    expect(later.gameHub.state.rulesSeen.has(FLASHCARDS_ROW)).toBe(false);
  });

  it('refuses a mode that cannot start before its rules, and says which to play instead', async () => {
    const app = await phone().launch();

    expect(await play(app, 'correction', true)).toEqual({
      kind: 'refused',
      toast: {
        of: 'mode',
        modeId: 'correction',
        mixRefusal: undefined,
        suggested: { modeId: 'stress', first: true },
      },
    });
    expect(app.game.state.current).toBeUndefined();
  });

  it('refuses with no toast while `gameModeToast` is off', async () => {
    const app = await phone().launch({ off: ['gameModeToast'] });

    expect(await play(app, 'correction')).toEqual({ kind: 'refused', toast: undefined });
  });

  it('refuses and reports a start that fails', async () => {
    const device = phone();
    const failure = new Error('no time limit');
    const broken: GameMode = {
      ...guessWord,
      id: 'test-broken',
      isOn: () => true,
      timeLimit: () => {
        throw failure;
      },
    };
    const app = await device.launch({ gameModes: [broken] });

    expect(await play(app, 'test-broken')).toMatchObject({
      kind: 'refused',
      toast: { modeId: 'test-broken', suggested: { modeId: 'stress', first: true } },
    });
    expect(device.reportError).toHaveBeenCalledWith(failure);
  });

  it('refuses a mode on offer that turns out short of Rounds as it starts', async () => {
    let short = false;
    const drying: GameMode = {
      ...guessWord,
      id: 'test-drying',
      isOn: () => true,
      buildRound: (...given) => (short ? undefined : guessWord.buildRound(...given)),
    };
    const app = await phone().launch({ gameModes: [drying] });
    expect(app.game.state.modes.find(({ modeId }) => modeId === 'test-drying')?.canStart).toBe(
      true,
    );
    short = true;

    expect(await play(app, 'test-drying')).toMatchObject({
      kind: 'refused',
      toast: { modeId: 'test-drying' },
    });
    expect(app.game.state.current).toBeUndefined();
  });

  it('fails on a mode that is not on offer', async () => {
    const app = await phone().launch();

    await expect(play(app, 'gone')).rejects.toThrow('gone');
  });

  it('deals Flashcards, or says they are too few', async () => {
    const app = await phone().launch({ off: ['gameModeToast'] });
    expect(await play(app, FLASHCARDS_ROW)).toEqual({ kind: 'started' });
    expect(app.flashcards.state?.status).toBe('playing');

    app.flashcards.leave();
    await leaveWords(app, 4);
    expect(await play(app, FLASHCARDS_ROW)).toEqual({
      kind: 'refused',
      toast: { of: 'flashcards' },
    });
  });
});

describe('what the Game hub keeps', () => {
  it('stays on the device: neither record syncs', async () => {
    const device = phone();
    const app = await device.launch();
    const before = new Set(device.records.keys());
    await app.gameHub.choose('timed');
    await app.gameHub.seeRules('timed');

    const written = [...device.records.keys()].filter((key) => !before.has(key));
    expect(written.sort()).toEqual(['game.hubChoice', 'game.rulesSeen.timed']);
    expect(written.some(syncs)).toBe(false);
  });

  it('is read again when another composition of the app run wrote it', async () => {
    const device = phone();
    const old = await device.launch();
    const app = await device.launch();
    await old.gameHub.choose('stress');
    await old.gameHub.seeRules('timed');

    await app.changedOutside();

    expect(app.gameHub.state.chosen).toBe('stress');
    expect(app.gameHub.state.rulesSeen.has('timed')).toBe(true);
  });
});
