import { dateParts, fill, pluralCount, type EditionStrings } from '@slovo/contracts';
import type {
  Composition,
  CrossingCrossword,
  CrossingCrosswordOpening,
  CrossingPlay,
  CrossingPuzzle,
  CrosswordSolve,
  DailyCrosswordProgress,
} from '@slovo/core';
import type { CrosswordDayCardState, CrosswordHubCell, CrosswordHubGrid } from '@slovo/ui';
import { useCallback, useSyncExternalStore } from 'react';

import { useCompositionRead } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { crossingMiniGrid } from './crossing-crossword';
import { solveTimeText } from './crossword-share';

/** What the Daily Crossword's card draws: the crossing one's card in board 08's states. */
export interface DailyCrosswordCardContent {
  readonly title: string;
  /** The red tag over its name while unsolved, «Щодня нове». */
  readonly kicker: string;
  readonly state: CrosswordDayCardState;
}

type Strings = EditionStrings['game']['dailyCrossword'];
type Dates = EditionStrings['dates'];

/** The day and month of a date, such as «26 жовтня». */
function dayOf(date: string, strings: Strings, dates: Dates): string {
  const [, month = 0, day = 0] = date.split('-').map(Number);
  if (dates.months[month - 1] === undefined)
    throw new Error(`The Daily Crossword's date «${date}» has no month`);
  return fill(strings.dated, dateParts(dates, { day, month }, 'full'));
}

/** The solved card's time line: «за {time} · без підказок», «за {time}» after a hint, none for a record with no time. */
function resultOf(solve: CrosswordSolve, strings: Strings): string | undefined {
  if (solve.solveSeconds === undefined) return undefined;
  const time = fill(strings.solvedIn, { time: solveTimeText(solve.solveSeconds) });
  return solve.hinted ? time : `${time} · ${strings.noHints}`;
}

/**
 * The small grid of the hub's card while unsolved: once started, the letters
 * in so far red; before, the cells of the first Word.
 */
function hubGrid(
  puzzle: CrossingPuzzle,
  state: CrossingCardState['state'],
  started: boolean,
): CrosswordHubGrid {
  const grid = crossingMiniGrid(puzzle, state);
  const first = puzzle.words[0];
  const inFirst = (row: number, column: number) => {
    if (first === undefined) return false;
    const along =
      first.direction === 'across' ? column - first.start.column : row - first.start.row;
    const across =
      first.direction === 'across' ? row - first.start.row : column - first.start.column;
    return across === 0 && along >= 0 && along < first.letters.length;
  };
  return grid.map((cells, row) =>
    cells.map((cell, column): CrosswordHubCell => {
      if (cell.kind === 'block') return 'block';
      const lit = started ? cell.letter !== undefined : inFirst(row, column);
      return lit ? 'lit' : 'cell';
    }),
  );
}

/** The crossing Daily Crossword's card in the Edition's texts, by how far the reader is. */
function crossingCard(
  { puzzle, state, solve, progress }: CrossingCardState,
  strings: Strings,
  dates: Dates,
): DailyCrosswordCardContent {
  const day = dayOf(puzzle.date, strings, dates);
  if (solve !== undefined)
    return {
      title: `${strings.title} · ${day}`,
      kicker: strings.kicker,
      state: {
        kind: 'solved',
        mark: strings.solvedMark,
        result: resultOf(solve, strings),
        grid: crossingMiniGrid(puzzle, state).map((cells) =>
          cells.map((cell) => cell.kind === 'cell'),
        ),
      },
    };
  const grid = hubGrid(puzzle, state, progress === 'started');
  if (progress === 'started')
    return {
      title: strings.title,
      kicker: strings.kicker,
      state: {
        kind: 'resume',
        line: day,
        action: strings.resume,
        solved: state.words.filter((word) => word.kind === 'solved').length,
        total: puzzle.words.length,
        grid,
      },
    };
  const size = fill(strings.size, { size: String(grid.length) });
  const words = pluralCount(edition.locale)(strings.words, puzzle.words.length);
  return {
    title: strings.title,
    kicker: strings.kicker,
    state: {
      kind: 'start',
      line: fill(strings.cardLine, { day, size, words }),
      action: strings.start,
      grid,
    },
  };
}

/** Today's crossing Daily Crossword, the play kept, its solve, synced in the XP log, and how far the reader is. */
interface CrossingCardState {
  readonly puzzle: CrossingPuzzle;
  readonly state: CrossingPlay;
  readonly solve: CrosswordSolve | undefined;
  readonly progress: DailyCrosswordProgress;
}

/** Today's crossword, as the composition's Daily Crossword opens it. */
const openToday = (composition: Composition) => composition.dailyCrossword.open();
/** The Daily Crossword, which tells when the crossword to open may be another, such as on a new local day. */
const todayChanges = (composition: Composition) => composition.dailyCrossword;

const FAILURE = 'Could not open the Daily Crossword';

/** Today's Daily Crossword for its screen: as the Core opened it, or `failed` when the opening failed. */
export type DailyCrosswordScreenOpening = CrossingCrosswordOpening | { readonly kind: 'failed' };

/**
 * Today's Daily Crossword for its screen, as the composition's Daily
 * Crossword opens it, opened again in a composition reopened and whenever
 * the crossword to open may be another: `undefined` while it first opens. An
 * opening that fails is logged.
 */
export function useDailyCrossword(): DailyCrosswordScreenOpening | undefined {
  const reading = useCompositionRead(openToday, FAILURE, todayChanges);
  if (reading.status === 'loading') return undefined;
  return reading.status === 'ready' ? reading.value : { kind: 'failed' };
}

const unsubscribed = () => undefined;

/** The crossword's play and solve, kept up to date while there is one. */
function useCardState(crossword: CrossingCrossword | undefined): CrossingCardState | undefined {
  const subscribe = useCallback(
    (listener: () => void) => crossword?.subscribe(listener) ?? unsubscribed,
    [crossword],
  );
  const state = useSyncExternalStore(subscribe, () => crossword?.state);
  const solve = useSyncExternalStore(subscribe, () => crossword?.solve);
  if (crossword === undefined || state === undefined) return undefined;
  return { puzzle: crossword.puzzle, state, solve, progress: crossword.progress };
}

/**
 * The card of today's Daily Crossword: the same crossword its screen plays,
 * so it shows what the screen left, again in a composition reopened and on a
 * new local day; nothing while it is first read, with its Feature Switch off
 * or on a day no pattern fills. A read that fails is logged and shows no card.
 */
export function useDailyCrosswordCard(): DailyCrosswordCardContent | undefined {
  const reading = useCompositionRead(openToday, FAILURE, todayChanges);
  const crossword =
    reading.status === 'ready' && reading.value.kind === 'open'
      ? reading.value.crossword
      : undefined;
  const state = useCardState(crossword);
  if (state === undefined) return undefined;
  const { dailyCrossword: strings } = editionStrings.game;
  return crossingCard(state, strings, editionStrings.dates);
}
