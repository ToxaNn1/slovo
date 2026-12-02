import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type FeatureSwitch, fill, switchedOn, type Word } from '@slovo/contracts';
import {
  openComposition,
  systemRandom,
  type AnalyticsPort,
  type Composition,
  type CrossingWord,
  type Edition,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState } from '@slovo/core/testing';
import { crossingCrosswordLayout, fontScaleCap, typeRoles } from '@slovo/ui/tokens';
import { router } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Share, StyleSheet } from 'react-native';

import GameScreen from '../app/game';
import GameLayout from '../app/game/_layout';
import DailyCrosswordScreen from '../app/game/crossword';
import { editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import {
  GAMES_BOARD_SWITCHES,
  opened,
  settingsAt,
  switchedTo,
  testShell,
  analyticsInto,
} from '../shell/test-support';
import { SCREEN_OPEN_TIMEOUT_MS } from '../open-screen';
import { CROSSING_LEMMAS } from './crossing-crossword.test-support';

/** The local date the tests' clock reads. */
const TODAY = '2026-10-26';

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

/** Whether the app is in the foreground, as a test moves it, and who listens to it. */
let mockInForeground = true;
const mockForegroundListeners = new Set<() => void>();

jest.mock('../foreground/in-foreground', () => ({
  useInForeground: () =>
    jest.requireActual<typeof import('react')>('react').useSyncExternalStore(
      (listener: () => void) => {
        mockForegroundListeners.add(listener);
        return () => {
          mockForegroundListeners.delete(listener);
        };
      },
      () => mockInForeground,
    ),
}));

/** Sends the app to the background, or brings it back to the foreground, and lets the Core keep what it keeps. */
async function moveApp(to: 'background' | 'foreground') {
  mockInForeground = to === 'foreground';
  await settle(() => {
    for (const listener of mockForegroundListeners) listener();
  });
}

/** Passes this many seconds of the clock, tick by tick. */
const pass = (seconds: number) =>
  settle(() => {
    jest.advanceTimersByTime(seconds * 1000);
  });

/** A Word of one Category, with nothing but what the Game reads. */
const word = (index: number): Word => ({
  kind: 'word',
  id: `w_test${String(index)}`,
  lemma: `слово${String(index)}`,
  stress: [2],
  partOfSpeech: 'noun',
  primaryDefinition: `The meaning of test${String(index)}.`,
  extraDefinitions: [],
  examples: [{ text: `Речення ${String(index)}: ось слово${String(index)} тут.` }],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  retired: false,
});

/**
 * Runs what a tap starts, and lets the navigators and the Core finish it:
 * the test renderer runs on fake timers, and the crossing crossword's clock
 * ticks on an interval, so only the timers due so far run.
 */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    jest.advanceTimersByTime(0);
  });
}

/** The Analytics events the Core sent, by name and properties. */
let events: unknown[][] = [];

const analytics: AnalyticsPort = {
  track: (event, properties) => void events.push([event, properties]),
  stop: () => undefined,
};

/**
 * The Game tab as the app routes it, opened on its mode screen over a fresh
 * composition, with a Share Card capture when the binary has one.
 */
async function renderGame({
  on = [],
  off = [],
  fills = true,
  solvedElsewhere,
  failsToOpen = false,
}: {
  /** Feature Switches turned on, such as the Games boards' `crosswordSolveTime`. */
  on?: readonly FeatureSwitch[];
  /** Feature Switches turned off, such as `dailyCrossword`. */
  off?: readonly FeatureSwitch[];
  /** Whether the Words hold the ones that fill today's crossword. */
  fills?: boolean;
  /** Today's solve another device synced in the XP log, with no progress on this device. */
  solvedElsewhere?: { readonly solveSeconds?: number; readonly hinted?: boolean };
  /** Whether opening the crossing Daily Crossword throws. */
  failsToOpen?: boolean;
} = {}) {
  events = [];
  mockInForeground = true;
  // The Games boards' switches start off; `on` turns the ones a test needs on.
  const switched: Edition = {
    ...edition,
    isFeatureEnabled: switchedOn(
      (feature) =>
        !off.includes(feature) &&
        // The UA Edition hides the Daily Crossword for now (owner, 15.11); these tests open it.
        (feature === 'dailyCrossword' ||
          on.includes(feature) ||
          (!GAMES_BOARD_SWITCHES.includes(feature) && edition.isFeatureEnabled(feature))),
    ),
  };
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [
        ...Array.from({ length: fills ? 15 : 1 }, (_, i) => word(i)),
        // Words of the Edition's alphabet, which fill the crossing grid.
        ...(fills ? CROSSING_LEMMAS : []).map((lemma) => ({
          ...word(0),
          id: `w_${lemma}`,
          lemma,
          stress: [0],
          // Clues of one line to four, as the Edition's are on a 375pt-wide phone.
          primaryDefinition:
            lemma.length > 4
              ? FOUR_LINE_CLUE
              : `The meaning of ${lemma}.${' A longer clue.'.repeat(lemma.length - 3)}`,
        })),
      ],
    }),
    edition: switched,
    userState: await seedUserState(
      solvedElsewhere === undefined
        ? {}
        : {
            xpLog: {
              [`daily-crossword-${TODAY}`]: {
                kind: 'xp',
                date: TODAY,
                at: `${TODAY}T07:00:00.000Z`,
                source: 'daily-crossword',
                amount: 20,
                ...solvedElsewhere,
              },
            },
          },
    ),
    clock: { now: () => new Date('2026-10-26T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    analytics: analyticsInto(analytics),
  });
  if (failsToOpen)
    jest
      .spyOn(composition, 'openDailyCrossword')
      .mockRejectedValue(new Error('The Language Pack could not be read'));
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(switched),
    settings: await settingsAt(),
  });
  const app = await renderApp(
    {
      'game/_layout': GameLayout,
      'game/index': GameScreen,
      'game/crossword': DailyCrosswordScreen,
    },
    { shell, initialUrl: '/game' },
  );
  await settle();
  return { pathname: () => app.getPathname() };
}

/** What the Daily Crossword's card on the mode screen reads. */
const card = () => String(screen.getByTestId('daily-crossword').props['accessibilityLabel']);

/**
 * Opens the crossword from its card, a while after the screen before opened:
 * the test renderer's stack reports no transition's end, so the screen
 * opener waits out its limit before it takes another tap.
 */
const openFromCard = () =>
  settle(() => {
    jest.advanceTimersByTime(SCREEN_OPEN_TIMEOUT_MS);
    return fireEvent.press(screen.getByTestId('daily-crossword'));
  });

/** Goes back from the crossword to the mode screen. */
const back = () => settle(() => fireEvent.press(screen.getByTestId('daily-crossword-screen-back')));

/** Today's crossing Daily Crossword as the composition opens it again, with the progress kept. */
async function crossing() {
  const opening = await composition.openDailyCrossword();
  if (opening.kind !== 'open') throw new Error(`Expected the puzzle, got ${opening.kind}`);
  return opening.crossword;
}

const crossingPuzzle = async () => (await crossing()).puzzle;

/** The Solve time kept so far, in seconds. */
const keptSeconds = async () => (await crossing()).state.seconds;

const { dailyCrossword: texts } = editionStrings.game;

/** The clue bar's chip, such as «1→». */
const chip = ({ number, direction }: CrossingWord) =>
  within(screen.getByTestId('crossing-crossword-clue')).getByText(
    `${String(number)}${direction === 'across' ? '→' : '↓'}`,
  );

/** What VoiceOver reads for the clue bar's clue. */
const clueLabel = () =>
  String(screen.getByTestId('crossing-crossword-clue-clue').parent?.props['accessibilityLabel']);

const wordName = ({ number, direction }: CrossingWord) =>
  fill(texts.wordName, { number: String(number), direction: texts[direction] });

/**
 * Traces these tiles of the current Word's wheel the way VoiceOver does,
 * tile by tile as buttons, then «Перевірити».
 */
async function trace(tiles: readonly number[]) {
  for (const tile of tiles)
    await settle(() =>
      fireEvent.press(screen.getByTestId(`crossing-crossword-wheel-tile-${String(tile)}`)),
    );
  await settle(() => fireEvent.press(screen.getByText(texts.check)));
}

/** The tiles of a Word's wheel that spell it, each tile once. */
function tilesOf({ letters, wheel }: CrossingWord): number[] {
  const used = new Set<number>();
  return letters.map((letter) => {
    const tile = wheel.findIndex((candidate, i) => candidate === letter && !used.has(i));
    used.add(tile);
    return tile;
  });
}

/** Selects a Word by a tap on its first cell, and a second tap where it crosses another. */
async function selectWord(target: CrossingWord) {
  const { row, column } = target.start;
  const first = `crossing-crossword-grid-${String(row)}-${String(column)}`;
  await settle(() => fireEvent.press(screen.getByTestId(first)));
  if (!clueLabel().startsWith(`${wordName(target)}.`))
    await settle(() => fireEvent.press(screen.getByTestId(first)));
}

/** Selects a Word, then traces it right. */
async function solveWord(target: CrossingWord) {
  await selectWord(target);
  await trace(tilesOf(target));
}

describe('the Daily Crossword’s card, as the Core opens the crossword', () => {
  it('shows the crossing one while the Daily Crossword is on', async () => {
    await renderGame();
    expect(card()).toBe('Щодня нове. Кросворд дня. 26 жовтня, 5×5 · 5 слів. Розгадати');
  });

  it('shows none on a day no pattern fills the crossing one', async () => {
    await renderGame({ fills: false });
    expect(screen.queryByTestId('daily-crossword')).toBeNull();
  });

  it('shows none while the Daily Crossword is off', async () => {
    await renderGame({ off: ['dailyCrossword'] });
    expect(screen.queryByTestId('daily-crossword')).toBeNull();
  });
});

/** A clue of the Edition that wraps to four lines on a 375pt-wide phone (29.11 check). */
const FOUR_LINE_CLUE =
  'Рідке тісто з дріжджами чи закваскою, яке ставлять підійти, а потім замішують на ньому хліб.';

describe('the crossing Daily Crossword', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  });

  it('opens from its card on the first Word’s clue, which a tap on a cell and «next» move', async () => {
    await renderGame();
    await openFromCard();
    const { words } = await crossingPuzzle();
    const [first, second] = words;
    if (first === undefined || second === undefined) throw new Error('Expected two Words');

    expect(screen.getByTestId('crossing-crossword-grid')).toBeOnTheScreen();
    expect(screen.getByText('Веди пальцем по літерах, щоб скласти слово')).toBeOnTheScreen();
    expect(chip(first)).toBeOnTheScreen();
    expect(screen.getByTestId('crossing-crossword-clue-clue')).toHaveTextContent(first.clue);
    expect(clueLabel()).toBe(`${wordName(first)}. ${first.clue}`);

    await settle(() => fireEvent.press(screen.getByLabelText('Наступне слово')));
    expect(clueLabel()).toBe(`${wordName(second)}. ${second.clue}`);

    const down = words.find(({ direction }) => direction === 'down');
    if (down === undefined) throw new Error('Expected a Word down');
    await selectWord(down);
    expect(chip(down)).toBeOnTheScreen();
    expect(clueLabel()).toBe(`${wordName(down)}. ${down.clue}`);
  });

  it('fills the current Word traced by VoiceOver’s tiles and «Перевірити», and shortens the line', async () => {
    await renderGame();
    await openFromCard();
    const [first] = (await crossingPuzzle()).words;
    if (first === undefined) throw new Error('Expected a Word');

    await trace(tilesOf(first));

    const { row, column } = first.start;
    const label = String(
      screen.getByTestId(`crossing-crossword-grid-${String(row)}-${String(column)}`).props[
        'accessibilityLabel'
      ],
    );
    expect(label.startsWith(`${first.letters[0] ?? ''}. `)).toBe(true);
    expect(label).toContain(wordName(first));
    expect(screen.getByText('Веди пальцем по літерах')).toBeOnTheScreen();
    expect(screen.queryByText('Десь закралася помилка. Шукай уважніше!')).toBeNull();
  });

  it('fills the first empty cell of the current Word by «Підказка» in the header', async () => {
    await renderGame({ on: ['crosswordHint'] });
    await openFromCard();
    const { words, prefilled } = await crossingPuzzle();
    const [first] = words;
    if (first === undefined) throw new Error('Expected a Word');
    const empty = first.letters.findIndex((_, i) => {
      const row = first.start.row + (first.direction === 'down' ? i : 0);
      const column = first.start.column + (first.direction === 'across' ? i : 0);
      return !prefilled.some(({ place }) => place.row === row && place.column === column);
    });
    const row = first.start.row + (first.direction === 'down' ? empty : 0);
    const column = first.start.column + (first.direction === 'across' ? empty : 0);
    const cellLabel = () =>
      String(
        screen.getByTestId(`crossing-crossword-grid-${String(row)}-${String(column)}`).props[
          'accessibilityLabel'
        ],
      );
    expect(cellLabel().startsWith(`${texts.emptyCell}. `)).toBe(true);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Підказка' })));

    expect(cellLabel().startsWith(`${first.letters[empty] ?? ''}. `)).toBe(true);
  });

  it('shows no «Підказка» while the Crossword Hint is off', async () => {
    await renderGame();
    await openFromCard();
    expect(screen.getByTestId('crossing-crossword-grid')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Підказка' })).toBeNull();
  });

  it('says «Десь закралася помилка. Шукай уважніше!» for a trace that spells no Word', async () => {
    await renderGame();
    await openFromCard();
    const [first] = (await crossingPuzzle()).words;
    if (first === undefined) throw new Error('Expected a Word');
    const right = tilesOf(first);
    const decoy = first.wheel.findIndex((_, i) => !right.includes(i));
    const wrong = [decoy, ...right.slice(1)];

    await trace(wrong);

    expect(screen.getByTestId('crossing-crossword-miss')).toHaveTextContent(
      'Десь закралася помилка. Шукай уважніше!',
    );
    expect(screen.queryByText('Веди пальцем по літерах, щоб скласти слово')).toBeNull();
  });

  it('clears a missed trace’s letters and its line as the clue changes by «next», a tap and a solve', async () => {
    await renderGame();
    await openFromCard();
    const { words } = await crossingPuzzle();
    const [first, second] = words;
    if (first === undefined || second === undefined) throw new Error('Expected two Words');
    const miss = async (target: CrossingWord) => {
      const right = tilesOf(target);
      const decoy = target.wheel.findIndex((_, i) => !right.includes(i));
      await trace([decoy, ...right.slice(1)]);
      expect(screen.getByTestId('crossing-crossword-miss')).toBeOnTheScreen();
      expect(screen.getByTestId('crossing-crossword-wheel-chip-0')).toBeOnTheScreen();
    };
    const cleared = () => {
      expect(screen.queryByTestId('crossing-crossword-miss')).toBeNull();
      expect(screen.queryByTestId('crossing-crossword-wheel-chip-0')).toBeNull();
    };

    await miss(first);
    await settle(() => fireEvent.press(screen.getByLabelText('Наступне слово')));
    expect(clueLabel()).toBe(`${wordName(second)}. ${second.clue}`);
    cleared();

    await miss(second);
    await selectWord(first);
    cleared();

    await miss(first);
    await trace(tilesOf(first));
    expect(clueLabel()).not.toBe(`${wordName(first)}. ${first.clue}`);
    cleared();
  });

  it('keeps the grid’s cell and the room under it as the clue changes, the reader traces and a miss shows', async () => {
    await renderGame();
    await openFromCard();
    const { words } = await crossingPuzzle();
    const [first] = words;
    const other = words.find(({ clue }) => clue === FOUR_LINE_CLUE);
    if (first === undefined || other === undefined || first.clue === FOUR_LINE_CLUE) {
      throw new Error('Expected a short clue first and a four-line one later');
    }
    // A 375pt-wide phone: the grid's room is the screen less the screen's side padding.
    await settle(() =>
      fireEvent(screen.getByTestId('crossing-crossword-grid-room'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 250 } },
      }),
    );
    const { row, column } = first.start;
    const cell = `crossing-crossword-grid-${String(row)}-${String(column)}-face`;
    /** A size this view's style sets, such as `width`. */
    const size = (testID: string, key: 'width' | 'minHeight' | 'height') => {
      const style: unknown = StyleSheet.flatten(screen.getByTestId(testID).props['style']);
      const value: unknown =
        typeof style === 'object' && style !== null ? Reflect.get(style, key) : undefined;
      return value;
    };
    /** The clues the clue bar's room keeps a hidden bar of, as wide as the room each. */
    const kept = () =>
      words.map(({ clue }, i) => {
        const measure = screen.getByTestId(`crossing-crossword-clue-measure-${String(i)}`, {
          includeHiddenElements: true,
        });
        expect(measure).toHaveStyle({ width: '100%', flexShrink: 0 });
        within(measure).getByText(clue, { includeHiddenElements: true });
        return clue;
      });
    expect(kept()).toContain(FOUR_LINE_CLUE);
    expect(screen.getByTestId('crossing-crossword-clue-room')).toHaveStyle({
      flexDirection: 'row',
    });
    /** The cell's side, the room the clue bar keeps and the height the path slot keeps. */
    const sizes = () => ({
      cell: size(cell, 'width'),
      clues: kept(),
      slot: size('crossing-crossword-wheel-slot', 'height'),
    });
    const before = sizes();
    expect(before).toEqual({
      cell: expect.any(Number),
      clues: words.map(({ clue }) => clue),
      slot: expect.any(Number),
    });
    expect(before.cell).toBeLessThan(54);

    await selectWord(other);
    expect(screen.getByTestId('crossing-crossword-clue-clue')).toHaveTextContent(other.clue);
    expect(sizes()).toEqual(before);

    await settle(() => fireEvent.press(screen.getByTestId('crossing-crossword-wheel-tile-0')));
    expect(screen.getByTestId('crossing-crossword-wheel-chip-0')).toBeOnTheScreen();
    expect(sizes()).toEqual(before);

    const right = tilesOf(other);
    const decoy = other.wheel.findIndex((_, i) => !right.includes(i));
    // A tap on the last traced tile steps back from it.
    await settle(() => fireEvent.press(screen.getByTestId('crossing-crossword-wheel-tile-0')));
    await trace([decoy, ...right.slice(1)]);
    expect(screen.getByTestId('crossing-crossword-miss')).toBeOnTheScreen();
    expect(sizes()).toEqual(before);
  });

  it('lets the clue bar’s room give up the height kept for a longer clue', async () => {
    await renderGame();
    await openFromCard();
    expect(screen.getByTestId('crossing-crossword-clue-room')).toHaveStyle({ flexShrink: 1 });
  });

  it('caps the clue under the largest text sizes and draws it smaller, whole, in a short room', async () => {
    await renderGame();
    await openFromCard();
    const clue = () => screen.getByTestId('crossing-crossword-clue-clue');
    /** The size the clue is drawn at. */
    const drawn = () => {
      const style: unknown = StyleSheet.flatten(clue().props['style']);
      const of = (key: string) =>
        Number(typeof style === 'object' && style !== null ? Reflect.get(style, key) : NaN);
      return { fontSize: of('fontSize'), lineHeight: of('lineHeight') };
    };
    const full = typeRoles.crosswordClue;
    expect(fontScaleCap.clue).toBeLessThan(fontScaleCap.text);
    expect(clue().props['maxFontSizeMultiplier']).toBe(fontScaleCap.clue);
    // Never a cut line or an ellipsis: the clue keeps every line it needs.
    expect(clue().props['numberOfLines']).toBeUndefined();
    expect(clue().props['adjustsFontSizeToFit']).toBeUndefined();
    expect(drawn()).toEqual({ fontSize: full.size, lineHeight: full.lineHeight });

    const layOut = (testID: string, height: number) =>
      settle(() =>
        fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 343, height } },
        }),
      );
    const room = (height: number) => layOut('crossing-crossword-clue-room', height);
    const plate = (height: number) => layOut('crossing-crossword-clue-slot', height);
    // The live plate stands out of the row, so the room never cuts the lines it lays out.
    expect(screen.getByTestId('crossing-crossword-clue-slot')).toHaveStyle({
      position: 'absolute',
    });

    // At a normal text size the plate fits the room: the clue keeps the board's size.
    await room(141);
    await plate(120);
    expect(drawn()).toEqual({ fontSize: full.size, lineHeight: full.lineHeight });

    // In a short room the clue draws smaller, line height with it, until the plate fits.
    await room(83);
    await plate(200);
    const smaller = drawn();
    expect(smaller.fontSize).toBeLessThan(full.size);
    expect(smaller.fontSize).toBeGreaterThanOrEqual(
      full.size * crossingCrosswordLayout.clueLeastScale,
    );
    expect(smaller.lineHeight / smaller.fontSize).toBeCloseTo(full.lineHeight / full.size);
    // Once it fits, it stays.
    await plate(80);
    expect(drawn()).toEqual(smaller);

    // The room never goes under the least bar, so a plate is never clipped.
    await layOut('crossing-crossword-clue-least', 83);
    expect(screen.getByTestId('crossing-crossword-clue-room')).toHaveStyle({ minHeight: 83 });
  });

  it('shows «Розгадано!» once every Word is solved, and the card marks it solved', async () => {
    await renderGame();
    await openFromCard();
    const { words } = await crossingPuzzle();

    for (const target of words) await solveWord(target);

    expect(screen.getByTestId('daily-crossword-solved')).toHaveTextContent('Розгадано!');
    expect(screen.queryByTestId('crossing-crossword-wheel')).toBeNull();
    expect(screen.queryByRole('button', { name: 'До ігор' })).toBeNull();
    await back();
    expect(card()).toBe('Кросворд дня · 26 жовтня. ✓ Розгадано');
  });
  it('opens «Розгадано!» once every Word is solved: the grid with no letter, the share line, «Поділитися» and «До ігор» to the hub', async () => {
    const shared = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const app = await renderGame({
      on: ['crosswordSolvedScreen', 'crosswordSolveTime'],
    });
    await openFromCard();
    const { words } = await crossingPuzzle();
    await pass(33);

    for (const target of words) await solveWord(target);

    expect(screen.getByText('Розгадано!')).toBeOnTheScreen();
    expect(screen.getByText('Поділитися без спойлера')).toBeOnTheScreen();
    expect(screen.queryByTestId('crossing-crossword-wheel')).toBeNull();
    const line = screen.getByTestId('crossword-solved-share-line');
    expect(line).toHaveTextContent(/^SLOVO · Кросворд №\d+\d+:\d\d · без підказок$/);

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Поділитися' })));
    const [content] = shared.mock.calls[0] ?? [];
    const message = content !== undefined && 'message' in content ? (content.message ?? '') : '';
    expect(message).toMatch(/^SLOVO · Кросворд №\d+\n\d+:\d\d · без підказок\n/);
    const letters = new Set(words.flatMap((w) => w.letters));
    const lines = message.split('\n');
    expect(lines.at(-1)).toBe('Розгадай і ти: https://slovoapp.org');
    expect([...letters].some((c) => lines.slice(2, -1).join('').includes(c))).toBe(false);
    expect(screen.getByText('Готово. Жодної літери, лише квадрати.')).toBeOnTheScreen();

    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'До ігор' })));
    expect(app.pathname()).toBe('/game');
    expect(card()).toBe('Кросворд дня · 26 жовтня. ✓ Розгадано. за 0:33 · без підказок');
  });

  it('shows today solved on another device from the synced XP log: the card, «Розгадано!» and its time', async () => {
    await renderGame({
      on: ['crosswordSolvedScreen', 'crosswordSolveTime'],
      solvedElsewhere: { solveSeconds: 222 },
    });
    expect(card()).toBe('Кросворд дня · 26 жовтня. ✓ Розгадано. за 3:42 · без підказок');

    await openFromCard();

    expect(screen.getByText('Розгадано!')).toBeOnTheScreen();
    expect(screen.queryByTestId('crossing-crossword-wheel')).toBeNull();
    expect(screen.getByTestId('crossword-solved-share-line')).toHaveTextContent(
      /^SLOVO · Кросворд №\d+3:42 · без підказок$/,
    );
  });

  it('shows «Розгадано!» and every letter for today solved on another device, with the solved screen off', async () => {
    await renderGame({ solvedElsewhere: { hinted: true } });
    await openFromCard();
    const { words } = await crossingPuzzle();

    expect(screen.getByTestId('daily-crossword-solved')).toHaveTextContent('Розгадано!');
    const [first] = words;
    if (first === undefined) throw new Error('Expected a Word');
    const { row, column } = first.start;
    expect(
      screen.getByTestId(`crossing-crossword-grid-${String(row)}-${String(column)}`),
    ).toHaveTextContent(first.letters[0] ?? '', { exact: false });
  });

  it('shows no card and sends the screen back to the Game when it cannot open', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = await renderGame({ failsToOpen: true });

    expect(screen.queryByTestId('daily-crossword')).toBeNull();
    await settle(() => {
      router.push('/game/crossword');
    });

    expect(app.pathname()).toBe('/game');
  });

  it('turns to the next local day’s crossword on a return to the foreground after midnight', async () => {
    const app = await renderGame();
    await openFromCard();
    expect(screen.getByTestId('crossing-crossword-grid')).toBeOnTheScreen();
    // The next local day has no crossword: no pattern fills it.
    jest.spyOn(composition, 'openDailyCrossword').mockResolvedValue({ kind: 'no-fill' });

    await moveApp('background');
    await moveApp('foreground');
    expect(app.pathname()).toBe('/game/crossword');

    await moveApp('background');
    jest.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    await moveApp('foreground');
    expect(app.pathname()).toBe('/game');
    expect(screen.queryByTestId('daily-crossword')).toBeNull();
  });

  it('drops «без підказок» from the share line once «Підказка» filled a letter', async () => {
    await renderGame({
      on: ['crosswordSolvedScreen', 'crosswordSolveTime', 'crosswordHint'],
    });
    await openFromCard();
    const { words } = await crossingPuzzle();
    await settle(() => fireEvent.press(screen.getByRole('button', { name: 'Підказка' })));

    for (const target of words) await solveWord(target);

    const line = screen.getByTestId('crossword-solved-share-line');
    expect(line).toHaveTextContent(/^SLOVO · Кросворд №\d+\d+:\d\d$/);
  });

  it('counts the Solve time on screen only: it pauses in the background and on leave, and goes on when the reader comes back', async () => {
    await renderGame({ on: ['crosswordSolveTime'] });
    await openFromCard();
    await pass(5);
    await moveApp('background');
    const beforeBackground = await keptSeconds();
    expect(beforeBackground).toBeGreaterThanOrEqual(5);
    expect(beforeBackground).toBeLessThan(10);

    await pass(60);
    await moveApp('foreground');
    await pass(3);
    await back();
    const afterReturn = await keptSeconds();
    expect(afterReturn - beforeBackground).toBeGreaterThanOrEqual(3);
    expect(afterReturn - beforeBackground).toBeLessThan(10);

    await pass(60);
    expect(await keptSeconds()).toBe(afterReturn);
    await openFromCard();
    await pass(2);
    await back();
    const afterSecondVisit = await keptSeconds();
    expect(afterSecondVisit - afterReturn).toBeGreaterThanOrEqual(2);
    expect(afterSecondVisit - afterReturn).toBeLessThan(10);
  });

  it('keeps no time with crosswordSolveTime off', async () => {
    await renderGame();
    await openFromCard();
    await pass(5);
    await back();
    expect(await keptSeconds()).toBe(0);
  });
});
