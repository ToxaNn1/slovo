import { fill, type EditionStrings } from '@slovo/contracts';
import {
  crossingCellKey,
  crossingGridOf,
  type CrosswordSolve,
  type CrossingCrossword,
  type CrossingReaderAction,
  type CrossingPlay,
  type CrossingPuzzle,
  type CrossingWord,
  type PuzzlePlace,
} from '@slovo/core';
import type { CrossingGridCell, CrosswordMiniCell, WheelMiss } from '@slovo/ui';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';

import { editionStrings } from '../edition/edition';
import { useInForeground } from '../foreground/in-foreground';
import { keep } from '../keep';
import { useSubscribed } from '../opening';

type Strings = EditionStrings['game']['dailyCrossword'];

const letterAt = (state: Pick<CrossingPlay, 'cells'>, place: PuzzlePlace) => {
  const cell = state.cells[crossingCellKey(place)];
  return cell === undefined || cell.kind === 'empty' ? undefined : cell.letter;
};

/** A Word by its number and direction, as VoiceOver reads it, e.g. «1 по горизонталі». */
const crossingWordName = ({ number, direction }: CrossingWord, strings: Strings) =>
  fill(strings.wordName, { number: String(number), direction: strings[direction] });

/**
 * The grid as the crossing grid draws it: blocks, letters, numbers, the
 * current and the solved Words; every letter once it is solved, on another
 * device too.
 */
function crossingCells(
  puzzle: CrossingPuzzle,
  state: Pick<CrossingPlay, 'current' | 'words' | 'cells'>,
  strings: Strings,
  solved: boolean,
): CrossingGridCell[][] {
  const current = state.current;
  return crossingGridOf(puzzle).map((spots, row) =>
    spots.map((spot, column): CrossingGridCell => {
      if (spot.kind === 'block') return { kind: 'block' };
      const words = spot.words.flatMap((i) => puzzle.words[i] ?? []);
      const letter = solved ? spot.answer : letterAt(state, { row, column });
      const starting = words.find(
        ({ start }) => start.row === row && start.column === column,
      )?.number;
      return {
        kind: 'cell',
        letter,
        number: starting,
        current: spot.words.includes(current),
        solved: solved || spot.words.some((i) => state.words[i]?.kind === 'solved'),
        label: fill(strings.crossingCellLabel, {
          cell: letter ?? strings.emptyCell,
          words: words.map((word) => crossingWordName(word, strings)).join(', '),
          row: String(row + 1),
          column: String(column + 1),
        }),
      };
    }),
  );
}

/** The small grid of the crossing Daily Crossword's card: its blocks, and the letters in so far. */
export function crossingMiniGrid(
  puzzle: CrossingPuzzle,
  state: Pick<CrossingPlay, 'current' | 'words' | 'cells'>,
): CrosswordMiniCell[][] {
  return crossingGridOf(puzzle).map((spots, row) =>
    spots.map((spot, column): CrosswordMiniCell =>
      spot.kind === 'block'
        ? { kind: 'block' }
        : { kind: 'cell', letter: letterAt(state, { row, column }) },
    ),
  );
}

/** Today's crossing Daily Crossword on its screen: what it draws, and the reader's moves. */
export interface CrossingCrosswordPlay {
  readonly puzzle: CrossingPuzzle;
  readonly cells: CrossingGridCell[][];
  /** The current Word's chip, e.g. «1→», its clue and what VoiceOver reads for the clue. */
  readonly clue: { readonly number: string; readonly text: string; readonly label: string };
  /** Every Word's chip and clue, which the clue bar keeps the room of. */
  readonly clues: readonly { readonly number: string; readonly clue: string }[];
  readonly wheel: readonly string[];
  readonly trace: readonly number[];
  /** The last trace that spelled no Word, which the wheel shows in ink and shakes. */
  readonly miss: WheelMiss | undefined;
  /** Whether a Word is solved yet, which shortens the line over the wheel. */
  readonly entered: boolean;
  /** Whether the hand coach shows: until the reader's first touch on this screen. */
  readonly coach: boolean;
  /**
   * Today's solve as the Core answers it, with its Solve time and
   * whether the Crossword Hint filled a letter; `undefined` until it is solved.
   * The time counting on screen is the Core's to keep: the view is not drawn
   * again each second.
   */
  readonly solve: CrosswordSolve | undefined;
  readonly select: (place: PuzzlePlace) => void;
  readonly next: () => void;
  readonly extend: (tile: number) => void;
  readonly stepBack: () => void;
  readonly release: () => void;
  /** Asks the Crossword Hint, which fills one letter of the current Word; `undefined` while the Edition offers none. */
  readonly hint: (() => void) | undefined;
}

const DIRECTION_MARK = { across: '→', down: '↓' } as const;

/** A Word's chip on the clue bar, such as «1→». */
const chipOf = ({ number, direction }: Pick<CrossingWord, 'number' | 'direction'>) =>
  `${String(number)}${DIRECTION_MARK[direction]}`;

const SUBJECT = 'the crossing Daily Crossword';

/**
 * Today's crossing Daily Crossword for its screen, drawn from the Core's
 * crossword as it tells of each move, miss and solve. The Core counts the
 * Solve time while the screen is in front and the app in the foreground; as
 * the screen leaves or the app goes to the background it keeps the progress
 * and the time pauses, until the reader comes back. Leaving the screen
 * clears its miss and brings the hand coach back. A move that fails is
 * logged and changes nothing.
 */
export function useCrossingCrossword(crossword: CrossingCrossword): CrossingCrosswordPlay {
  const inForeground = useInForeground();
  useFocusEffect(
    useCallback(() => {
      if (!inForeground) return undefined;
      crossword.resume();
      return () => {
        void keep(SUBJECT, crossword.pause());
      };
    }, [crossword, inForeground]),
  );
  useEffect(
    () => () => {
      crossword.leave();
    },
    [crossword],
  );

  const state = useSubscribed(crossword, (it) => it.state);
  const miss = useSubscribed(crossword, (it) => it.miss);
  const touched = useSubscribed(crossword, (it) => it.touched);
  const solve = useSubscribed(crossword, (it) => it.solve);
  const play = (action: CrossingReaderAction) => {
    void keep(SUBJECT, crossword.play(action));
  };

  const { puzzle } = crossword;
  const strings = editionStrings.game.dailyCrossword;
  const current = puzzle.words[state.current];
  const { current: currentWord, words, cells: filled } = state;
  // Built again only when what the grid shows changes, not at each letter of a trace.
  const cells = useMemo(
    () =>
      crossingCells(
        puzzle,
        { current: currentWord, words, cells: filled },
        strings,
        solve !== undefined,
      ),
    [puzzle, currentWord, words, filled, strings, solve],
  );
  const clues = useMemo(
    () => puzzle.words.map((word) => ({ number: chipOf(word), clue: word.clue })),
    [puzzle],
  );
  return {
    puzzle,
    cells,
    clues,
    clue: {
      number: current === undefined ? '' : chipOf(current),
      text: current?.clue ?? '',
      label:
        current === undefined
          ? ''
          : fill(strings.crossingClueLabel, {
              word: crossingWordName(current, strings),
              clue: current.clue,
            }),
    },
    wheel: current?.wheel ?? [],
    trace: state.trace,
    miss,
    entered: state.words.some(({ kind }) => kind === 'solved'),
    coach: !touched,
    solve,
    select: (place) => {
      play({ type: 'select', place });
    },
    next: () => {
      play({ type: 'next' });
    },
    extend: (tile) => {
      play({ type: 'extend', tile });
    },
    stepBack: () => {
      play({ type: 'stepBack' });
    },
    release: () => {
      play({ type: 'release' });
    },
    hint: crossword.hint
      ? () => {
          play({ type: 'hint' });
        }
      : undefined,
  };
}
