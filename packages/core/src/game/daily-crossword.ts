import { createInTurn } from '../in-turn';
import { todayKey, untilNextLocalDay, type LocalDate } from '../local-date';
import type { Schedule } from '../ports';
import type { Subject } from '../subject';
import { staged, writeStaged } from '../user-state/staged-write';
import { userStateRecords } from '../user-state-schema';
import { generateCrossingCrossword, type CrossingPuzzle } from './crossing-crossword';
import {
  filledLetters,
  isCrossingSolved,
  playCrossing,
  solvedIds,
  startCrossingPlay,
  type CrossingAction,
  type CrossingMove,
  type CrossingPlay,
} from './crossing-play';
import { noXp, type CrosswordPorts, type CrosswordSolve } from './crossword-ports';
import { seededRandomOf } from './seeded-random';
import { ofGames } from '../entries/in-games';

const { crossingCrosswordProgress } = userStateRecords;

/** The progress of the crossing Daily Crossword as this device kept it. */
type KeptProgress = NonNullable<ReturnType<typeof crossingCrosswordProgress.decode>>;

/**
 * How far the reader is with today's Daily Crossword, for its card: nothing
 * entered («Почати»), something entered («Продовжити»), or solved.
 */
export type DailyCrosswordProgress = 'untouched' | 'started' | 'solved';

/** What the reader does on the crossword: every action but the clock's, which the crossword counts itself. */
export type CrossingReaderAction = Exclude<CrossingAction, { readonly type: 'tick' }>;

/** A trace that spelled no Word: its letters, and its count among the misses so each is told apart. */
export interface CrossingMiss {
  readonly key: number;
  readonly letters: readonly string[];
}

/**
 * Today's crossing Daily Crossword in play, one for its card and its screen:
 * every value below stays the same until it tells its subscribers of a
 * change.
 */
export interface CrossingCrossword {
  readonly puzzle: CrossingPuzzle;
  /**
   * The play so far. Its seconds go on as the Solve time counts, which tells
   * no one: what draws the crossword is not drawn again each second.
   */
  readonly state: CrossingPlay;
  /**
   * Today's solve: the one the XP log records, which Sync brings from every
   * device, or the one this device's play made while the log keeps none,
   * with no Solve time; `undefined` until it is solved.
   */
  readonly solve: CrosswordSolve | undefined;
  /** How far the reader is, as the card says it: solved by {@link solve}, else by the letters filled. */
  readonly progress: DailyCrosswordProgress;
  /** The last trace that spelled no Word, until the current Word changes or the reader leaves the screen. */
  readonly miss: CrossingMiss | undefined;
  /** Whether the reader traced on the wheel since they came to the screen, which ends its hand coach. */
  readonly touched: boolean;
  /** Whether the Edition offers the Crossword Hint (`crosswordHint`); while it does not, a hint changes nothing. */
  readonly hint: boolean;
  /** Tells the listener of each move, miss and solve. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /**
   * Plays the reader's action and says what it did. A hint, or a move that
   * solves a Word, keeps the progress on this device first, so a failed
   * write changes nothing; the solve of the day appends its XP in the same
   * write.
   */
  play(action: CrossingReaderAction): Promise<CrossingMove>;
  /**
   * The crossword is on screen, with the app in the foreground: the Solve
   * time counts each whole second by the clock until it pauses, or until
   * the day is solved, here or on another device. With `crosswordSolveTime`
   * off it counts nothing.
   */
  resume(): void;
  /** Stops the Solve time and keeps the progress with the seconds so far: as the screen leaves or the app goes to the background. */
  pause(): Promise<void>;
  /** The reader left the screen: the next visit starts with no miss and the hand coach. */
  leave(): void;
}

/**
 * What opening the crossing Daily Crossword gives: `off` while the Edition
 * turns it off, `no-fill` when no block pattern fills with the Words within
 * the Rarity Range, so the card is not shown that day, or the
 * puzzle.
 */
export type CrossingCrosswordOpening =
  | { readonly kind: 'off' }
  | { readonly kind: 'no-fill' }
  | { readonly kind: 'open'; readonly crossword: CrossingCrossword };

/**
 * The Daily Crossword of the composition: today's crossword, made once per
 * local day and per Words within the Rarity Range, which its card and its
 * screen both open and follow.
 */
export interface DailyCrossword {
  /**
   * Opens today's crossword: the same one on every call until the local day
   * turns; none on a day no pattern fills or while it is off. While the
   * reader has not begun it, it follows the Words within the Rarity Range
   * when they fill another; once begun (started or solved) it stays the
   * day's, after a restart of the app too. An opening that fails is tried again on the next call.
   */
  open(): Promise<CrossingCrosswordOpening>;
  /**
   * Tells the listener the crossword to open may be another: other eligible
   * Words, or a new local day, which it learns from `dayTurned` and from its
   * own timer at the next local midnight on the clock and the Schedule.
   */
  subscribe(listener: () => void): () => void;
}

/** How often the Solve time reads the clock, in milliseconds, so each second counts on time. */
const TICK_MS = 1000;

/** The puzzle's Words, where they lie and the pre-filled cells, which the kept progress must match. */
function fingerprintOf(puzzle: CrossingPuzzle): string {
  const place = ({ row, column }: { row: number; column: number }) =>
    `${String(row)}.${String(column)}`;
  return [
    ...puzzle.words.map(({ word, direction, start }) =>
      [word.id, direction, place(start)].join(' '),
    ),
    ...puzzle.prefilled.map((cell) => `${place(cell.place)}=${cell.letter}`),
  ].join('\n');
}

type DailyCrosswordPorts = CrosswordPorts<'languageTraits'> & {
  /** Runs the Solve time's ticks and the timer of the next local midnight; without it neither runs. */
  schedule?: Schedule | undefined;
  dayTurned?: Pick<Subject<LocalDate>, 'subscribe'>;
  eligibility?: Pick<Subject<void>, 'subscribe'>;
};

/**
 * Opens the Daily Crossword of the composition (ADR 0013: its state stays in
 * memory per composition). Today's crossword is the crossing one of the
 * clock's local date; its seed is the date and the ids of the Words within
 * the Rarity Range, so every reader with the same Ceiling and Edition content
 * gets the same puzzle on a date. A crossword the reader has begun is never
 * swapped for another as the eligible Words change: it stays until the local
 * day turns, across a restart of the app, because the progress is kept with
 * the puzzle itself and its fingerprint. A new local date starts empty, and
 * an untouched crossword follows the eligible Words; the trace is never
 * kept. It is not a Game and never touches Seen or Knowledge Marks; its
 * progress stays on this device with no Sync. The Word
 * that solves the day appends its XP in the same write, which the XP log
 * gives once for the date (ADR 0066); the record carries the Solve time and
 * whether a hint was used, so they sync with it, and answers today's solve.
 */
export function openDailyCrossword(ports: DailyCrosswordPorts): DailyCrossword {
  const { clock, edition, entries, schedule, dayTurned, eligibility } = ports;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  /** Cancels the timer of the next local midnight, which runs while anyone listens. */
  let stopMidnight: (() => void) | undefined;
  const watchMidnight = (date: string) => {
    if (schedule === undefined) return;
    stopMidnight = schedule(() => {
      const now = todayKey(clock);
      watchMidnight(now);
      // A timer that fires early waits on for the day to turn.
      if (now !== date) tell();
    }, untilNextLocalDay(clock));
  };
  /** Today's opening, by its date; `stale` once the eligible Words changed, so it is made again. */
  let today:
    { date: string; stale: boolean; opening: Promise<CrossingCrosswordOpening> } | undefined;

  async function openOn(
    date: string,
    kept: CrossingCrosswordOpening | undefined,
  ): Promise<CrossingCrosswordOpening> {
    // A crossword the reader has begun stays today's whatever Words are eligible.
    if (kept?.kind === 'open' && kept.crossword.progress !== 'untouched') return kept;
    const read = await ports.userState.read(crossingCrosswordProgress);
    const progress = read?.date === date ? read : undefined;
    // So does the one begun before the app restarted, from the puzzle kept with it.
    const board = progress?.board;
    if (
      board !== undefined &&
      Object.keys(progress?.filled ?? {}).length > 0 &&
      fingerprintOf(board) === progress?.puzzle
    )
      return { kind: 'open', crossword: crosswordOf(date, board, progress, ports) };
    const generation = generateCrossingCrossword({
      date,
      words: ofGames(await entries.wordsInRarityRange()),
      alphabet: edition.languageTraits.alphabet,
      seeded: ports.seeded ?? seededRandomOf,
    });
    if (generation.kind === 'no-fill') return generation;
    // The same puzzle as before: the crossword in play goes on.
    if (
      kept?.kind === 'open' &&
      fingerprintOf(kept.crossword.puzzle) === fingerprintOf(generation.puzzle)
    )
      return kept;
    return { kind: 'open', crossword: crosswordOf(date, generation.puzzle, progress, ports) };
  }

  dayTurned?.subscribe(() => {
    tell();
  });
  eligibility?.subscribe(() => {
    if (today !== undefined) today = { ...today, stale: true };
    tell();
  });

  return {
    open: async () => {
      if (!edition.isFeatureEnabled('dailyCrossword')) return { kind: 'off' };
      const date = todayKey(clock);
      if (today?.date !== date || today.stale) {
        const before = today?.date === date ? today.opening : undefined;
        const opening = (async () =>
          openOn(date, before === undefined ? undefined : await before.catch(() => undefined)))();
        const mine = { date, stale: false, opening };
        today = mine;
        opening.catch(() => {
          // A failed opening is tried again on the next call.
          if (today === mine) today = undefined;
        });
      }
      return today.opening;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (stopMidnight === undefined) watchMidnight(todayKey(clock));
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stopMidnight?.();
        stopMidnight = undefined;
      };
    },
  };
}

/** Today's crossing crossword of the date's puzzle, with the progress this device kept of today when it is of this puzzle. */
function crosswordOf(
  date: string,
  puzzle: CrossingPuzzle,
  kept: KeptProgress | undefined,
  { userState, clock, edition, schedule, xp = noXp, analytics }: DailyCrosswordPorts,
): CrossingCrossword {
  const timed = edition.isFeatureEnabled('crosswordSolveTime');
  const hint = edition.isFeatureEnabled('crosswordHint');
  const fingerprint = fingerprintOf(puzzle);
  let state = startCrossingPlay(puzzle, kept?.puzzle === fingerprint ? kept : undefined);
  let miss: CrossingMiss | undefined;
  let misses = 0;
  let touched = false;
  const inTurn = createInTurn();
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  const progressOf = (play: CrossingPlay) =>
    crossingCrosswordProgress.change({
      date,
      puzzle: fingerprint,
      filled: filledLetters(play),
      solved: solvedIds(puzzle, play),
      hinted: play.hinted,
      seconds: play.seconds,
      board: puzzle,
    });

  const solveNow = (): CrosswordSolve | undefined =>
    xp.crosswordSolveOn(date) ??
    (isCrossingSolved(state) ? { solveSeconds: undefined, hinted: state.hinted } : undefined);
  /** Today's solve as last read, so it stays one value until it changes. */
  let solve = solveNow();
  const readSolve = () => {
    const now = solveNow();
    if (now?.solveSeconds !== solve?.solveSeconds || now?.hinted !== solve?.hinted) solve = now;
  };
  const unmoved = (): CrossingMove => ({ state, outcome: { kind: 'nothing' } });

  /** Plays an action in turn and keeps what it does; a hint or a hit is written first. */
  const played = (action: CrossingAction): Promise<CrossingMove> =>
    inTurn(async () => {
      if (action.type === 'hint' && !hint) return unmoved();
      if (action.type === 'tick' && (!timed || solve !== undefined)) return unmoved();
      const move = playCrossing(puzzle, state, action);
      const next = move.state;
      const hinted = action.type === 'hint' && next !== state;
      if (hinted || move.outcome.kind === 'hit') {
        const solves = isCrossingSolved(next);
        const award = solves
          ? xp.award({
              source: 'daily-crossword',
              date,
              ...(timed ? { solveSeconds: next.seconds } : {}),
              ...(next.hinted ? { hinted: true } : {}),
            })
          : undefined;
        await writeStaged(userState, [staged(progressOf(next)), award]);
        // Out of turn: the next play never waits for the network.
        // The Solve time counts the seconds on screen alone; with it off, no duration.
        if (solves)
          void analytics
            ?.track('dailyCrosswordSolved', {
              date,
              ...(timed ? { durationSeconds: next.seconds } : {}),
            })
            .catch(() => undefined);
      }
      const before = state;
      state = next;
      // The clock's seconds tell no one.
      if (action.type === 'tick') return move;
      if (move.outcome.kind === 'miss') {
        misses += 1;
        miss = { key: misses, letters: move.outcome.letters };
      } else if (next.current !== before.current) miss = undefined;
      if (action.type === 'extend') touched = true;
      readSolve();
      tell();
      return move;
    });

  /** Cancels the next tick of the Solve time while it counts. */
  let stopCounting: (() => void) | undefined;
  const crossword: CrossingCrossword = {
    puzzle,
    hint,
    get state() {
      return state;
    },
    get solve() {
      return solve;
    },
    get progress() {
      if (solve !== undefined) return 'solved';
      return Object.values(state.cells).some(({ kind }) => kind === 'filled')
        ? 'started'
        : 'untouched';
    },
    get miss() {
      return miss;
    },
    get touched() {
      return touched;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    play: (action) => played(action),
    resume() {
      if (stopCounting !== undefined || schedule === undefined) return;
      // The clock's time counted so far: a tick adds the whole seconds since.
      let counted = clock.now().getTime();
      const next = () => {
        stopCounting = schedule(() => {
          const seconds = Math.floor((clock.now().getTime() - counted) / 1000);
          if (seconds > 0) {
            counted += seconds * 1000;
            // A tick only changes the play in memory: it writes nothing that could fail.
            void played({ type: 'tick', seconds }).catch(() => undefined);
          }
          next();
        }, TICK_MS);
      };
      next();
    },
    pause() {
      stopCounting?.();
      stopCounting = undefined;
      return inTurn(() => userState.write(new Map(progressOf(state))));
    },
    leave() {
      if (miss === undefined && !touched) return;
      miss = undefined;
      touched = false;
      tell();
    },
  };
  return crossword;
}
