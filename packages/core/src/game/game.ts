import type { Analytics } from '../analytics/analytics';
import type { AskableKind, Entries } from '../entries/entries';
import { createInTurn, createSubscribers } from '../in-turn';
import type { Knowledge } from '../knowledge/knowledge';
import type { LocalDate } from '../local-date';
import type { OwnWords } from '../own-words/own-words';
import type { Clock, Random, Schedule } from '../ports';
import type { History } from '../saved/history';
import type { Subject } from '../subject';
import type { TextComparison } from '../text/text-comparison';
import type { UserState } from '../user-state/user-state';
import type { GivenAnswer } from './answer-forms';
import { createGameAnalytics } from './game-analytics';
import { createGameAwards } from './game-awards';
import { createFinishGame } from './game-finish';
import type { GameEdition, GameMode } from './game-mode';
import { createGameMoves } from './game-moves';
import { createGameOffers, plannedOffers } from './game-offers';
import { createPlayTime } from './game-play-time';
import { createGameSession } from './game-session';
import { createStartGame } from './game-start';
import type { GameState } from './game-state';
import type { GameRecords } from './game-xp';
import { createMoveOn } from './move-on';
import type { ReadsAgain } from '../read-again';
import { eligibleInGames, ofGames } from '../entries/in-games';
import { createTakeTurns, type Turns } from '../turns';
import {
  createListCheck,
  createListPlanner,
  createRoundPlanner,
  createRoundPlannerInTurns,
  createStartPlanner,
  LIST_GAME_MIN,
  listable,
} from './round-plan';

export type { RoundBlank } from './typed-form';
export type { GivenAnswer, RoundAnswer } from './answer-forms';
export type { GridCell, GridCellState } from './pairs-form';
export { answerBanner, type AnswerBanner } from './move-on';
export { answerOutcome, askedOutcome, gameEndOutcome, type GameOutcome } from './answer-outcome';
export type { GameTime, PlayedRound, PlayingGame, ReportableRound, Round } from './round-machine';
export { GAME_LIVES } from './game-start';
export {
  countsAsWon,
  type CurrentGame,
  type GameEnd,
  type GameModeOffer,
  type GameState,
  type OfferedBest,
} from './game-state';

/**
 * The Game: the Game Modes on offer and the Game in play, kept in memory for
 * the app session and never in the user state. A Game asks as many
 * different eligible Entries of the kinds its mode asks about as the mode's
 * Round limit, 15 by default (`roundsToPlanOf`), each pair of a grid
 * counted: up to 5 the reader is weak on, at places drawn at random among
 * its first 15 Rounds, the rest
 * those in History when there are at least 15, else any, from the least
 * rare to the rarest (see `createRoundPlanner`). A mode
 * with no Round limit asks them again, reshuffled, once it has asked them all. A mode may set its own Lives too, or none, and a time limit. Playing never writes Seen, History or Active Days; a Round
 * answered right writes its XP, and a finished Game its mode's Best result,
 * when it beats it, with the XP of the finished Game and of the
 * new Best result (ADR 0066).
 */
export interface Game {
  /**
   * The Game as it stands. A change never edits it: it makes a new one and
   * tells the subscribers, so it stays the same object until something changes.
   */
  readonly state: GameState;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /**
   * Starts a new Game in the mode, in place of any Game there is. When the
   * mode can't start, no Game starts, the mode screen shows and the mode's
   * offer says why, as it did before.
   */
  start(modeId: string): Promise<void>;
  /**
   * Starts a List Game in the mode, in place of any Game there is: one that
   * asks only the Eligible Entries of the list, a Collection's, Favorites or
   * History, its Distractors still from every eligible Entry. It has as many
   * Rounds as the mode can ask of the list, 15 at most, and needs 5; it keeps
   * no Best result and earns only the XP of its right Rounds, none for its
   * end (`GameRounds.list` says it is one). Nothing changes when the mode
   * can't start one, or with the `listGame` Feature Switch off.
   */
  startList(modeId: string, list: readonly string[]): Promise<void>;
  /**
   * The ids of the Game Modes on offer that can start a List Game of the
   * list, in the order they register: those with a Round limit and no time
   * limit that can ask at least 5 of its Eligible Entries. None with the
   * `listGame` Feature Switch off.
   */
  listModes(list: readonly string[]): Promise<readonly string[]>;
  /**
   * Whether any Game Mode can start a List Game of a list the user keeps
   * (Favorites, a Collection, History), as `listModes` says it, told at once.
   * Undefined while that hangs on Entries the Language Pack has not given yet,
   * as in the first moments after a launch: `listModes` waits for them.
   */
  canStartList(list: readonly string[]): boolean | undefined;
  /**
   * Answers the current Round in its form: an option picked, a vowel tapped,
   * a pair matched, chips in order or typed text. A wrong answer costs a Life
   * at once and marks the Round's Entry «Не знаю» in the background, before
   * the next «Далі» goes on. In a mode that moves on, the next Round comes at
   * once. The clock of a timed Game stops while the answered Round shows,
   * and runs again as the Game moves on, so the answer banner takes no play
   * time. Once the play time of a timed Game is up, the answer counts for
   * nothing and the Game ends, should its schedule not have ended it yet.
   * Resolves once the mark is written; a mark that fails to write rejects,
   * for the shell to log, and the Game goes on.
   * Nothing changes once the Round is answered, or on an answer of another
   * form than the Round's.
   */
  answer(given: GivenAnswer): Promise<void>;
  /**
   * «Далі» after an answer, or a tap on the answer banner before its delay
   * has passed, which moves the Game on at once: at 0 Lives the Game is lost; after the last Round
   * of the mode's limit, or the last one it has, it is won; otherwise the next Round comes. A Game that ends with more
   * right answers than the best result makes them it, kept before it shows; when
   * that write fails, nothing changes. Nothing changes before an answer.
   */
  next(): Promise<void>;
  /**
   * «Відкрити літеру»: opens the first blank of the current Round's typed
   * text, one letter at a time until one is left, at no cost. Nothing changes
   * in a Round without blanks, with one blank left or once it is answered.
   */
  openLetter(): void;
  /**
   * Keeps the answered Round until `done` settles as well as its banner's
   * delay has passed, with the banner on: so the screen has VoiceOver read
   * the banner before the next Round. Nothing changes once the delay has
   * passed or with no move on to come.
   */
  waitFor(done: Promise<unknown>): void;
  /**
   * Holds the Game while something shows over it, such as «Вийти з гри?» or
   * the sheet of «Погане питання?»: the clock of a timed Game stops and an
   * answered Round moves on by itself no sooner than the call it returns
   * releases it, which runs the clock again as `resume` would. Each hold
   * counts until its own release; a second release of one changes nothing.
   * «Далі» still moves the Game on at once.
   */
  hold(): () => void;
  /** Drops the Game in play or just over, so the mode screen shows again. It never writes the best result. */
  leave(): void;
  /**
   * Stops the clock of a timed Game in play, as the app goes to the
   * background, keeping the play time it has left. Nothing changes in
   * another Game or one already paused.
   */
  pause(): Promise<void>;
  /**
   * Runs the clock of a paused timed Game again, as the app comes back from
   * the background, from the play time it had left. Nothing changes in
   * another Game, one whose clock runs, one held, or one whose answered
   * Round shows: its clock runs again as it moves on.
   */
  resume(): Promise<void>;
}

/**
 * Opens the Game over the eligible Entries, History and the Knowledge Marks,
 * for the Core composition. It reads the modes on offer again on
 * `eligibility`, after a hide, a restore or a Mix change. The Game Modes come
 * in the order they register. Their offers say they are still planned until a
 * planning succeeds: the first is the one `dayTurned` starts, once the
 * composition is open, and on each `dayTurned` and `returned` the Game tries
 * again should every try have failed. The best result is read from the user
 * state once, when it opens, so open one per app session (the Core
 * composition does).
 */
export async function openGame({
  edition,
  comparison,
  entries,
  history,
  knowledge,
  ownWords,
  xp,
  level,
  userState,
  clock,
  random,
  schedule,
  turns,
  modes: registered,
  eligibility,
  dayTurned,
  returned,
  analytics,
}: {
  edition: GameEdition;
  /** The Edition's text comparison, built once by the composition. */
  comparison: TextComparison;
  entries: Pick<Entries, 'eligibleOfKind' | 'eligibleOfKindNow' | 'eligibleAmong'>;
  history: Pick<History, 'list'>;
  knowledge: Pick<Knowledge, 'weak' | 'answer' | 'confirm'>;
  /** The reader's Own Words, which «Пари» asks once they are on in Games. */
  ownWords: Pick<OwnWords, 'shownIn' | 'mark' | 'subscribe'>;
  /**
   * The XP log, which a right Round, a finished Game and a new Best result
   * earn XP in, and which keeps each Round answered wrong.
   */
  xp: GameRecords;
  /** The reader's Level now, which keeps the rarest Entries from a newcomer; undefined where there are no Levels. */
  level: () => number | undefined;
  userState: Pick<UserState, 'read' | 'write'>;
  /** What a timed Game's play time is told by. */
  clock: Pick<Clock, 'now'>;
  random: Random;
  /**
   * What a failed planning of the offers is tried again by, and what ends a
   * timed Game once its play time is up; without it, only the next
   * `planOffers` tries, and a timed Game ends on its first answer after.
   */
  schedule?: Schedule;
  /** The turns the offers are planned in; without them, as in tests, in one piece. */
  turns?: Turns | undefined;
  modes: readonly GameMode[];
  eligibility: Pick<Subject<void>, 'subscribe'>;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  returned: Pick<Subject<void>, 'subscribe'>;
  /** Where a Game started and finished go (ADR 0068). */
  analytics?: Pick<Analytics, 'track'>;
}): Promise<Game & ReadsAgain> {
  const ids = new Set<string>();
  for (const { id } of registered) {
    if (ids.has(id)) throw new Error(`Two Game Modes have the id «${id}»`);
    ids.add(id);
  }
  const gameOn = edition.isFeatureEnabled('game');
  const modes = gameOn ? registered.filter((mode) => mode.isOn(edition)) : [];
  const subscribers = createSubscribers();
  const inTurn = createInTurn();
  const awards = createGameAwards({ xp, userState });

  const bestResults = await awards.bestResults(modes);
  const session = createGameSession(
    { modes: plannedOffers(modes, bestResults), current: undefined, bestResults },
    subscribers.tell,
  );
  /** The one place that decides whether a mode can start, see `createRoundPlanner`. */
  const planners = {
    history,
    knowledge,
    random,
    edition,
    comparison,
    ownWords: () => ownWords.shownIn('games'),
    level,
  };
  const planRounds = createRoundPlanner(planners);
  const planList = createListPlanner(planners);
  const canPlanList = createListCheck(planners);
  const listOn = () => edition.isFeatureEnabled('listGame');
  const takeTurns = createTakeTurns(turns);
  const offers = createGameOffers({
    modes,
    entries,
    // A mode starts on its Entries alone, so it plays on once Own Words leave the Games.
    planInTurns: createRoundPlannerInTurns({ ...planners, ownWords: () => [] }, takeTurns),
    takeTurns,
    ownWords,
    awards,
    xp,
    schedule,
    session,
    inTurn,
  });
  const time = createPlayTime({
    clock,
    schedule,
    session,
    timeUp(ran) {
      // A write that fails leaves the Game to end on its next answer.
      inTurn(() => moves.timeUp(ran)).catch(() => undefined);
    },
    countedDown(ran) {
      inTurn(() => {
        moves.countedDown(ran);
        return Promise.resolve();
      }).catch(() => undefined);
    },
  });
  const moveOn = createMoveOn({ schedule, moveOn: (shown) => inTurn(() => moves.moveOn(shown)) });
  const gameAnalytics = createGameAnalytics({ clock, analytics });
  const start = createStartGame({
    edition,
    comparison,
    entries,
    modes,
    planRounds,
    planStart: createStartPlanner(planners),
    planList,
    // With no schedule, nothing moves it on.
    banner: schedule !== undefined,
    awards,
    analytics: gameAnalytics,
    time,
    moveOn,
    session,
  });
  const finish = createFinishGame({ modes, awards, analytics: gameAnalytics, session });
  const moves = createGameMoves({
    knowledge,
    ownWords,
    awards,
    analytics: gameAnalytics,
    time,
    moveOn,
    finish,
    session,
    inTurn,
  });

  eligibility.subscribe(() => inTurn(() => offers.followEligibility()));
  ownWords.subscribe(() => {
    offers.followOwnWords();
  });
  xp.subscribe(() => {
    inTurn(() => offers.followReset()).catch(() => undefined);
  });
  dayTurned.subscribe(() => {
    offers.plan();
  });
  returned.subscribe(() => {
    offers.plan();
  });

  return {
    get state(): GameState {
      return session.state;
    },
    subscribe: subscribers.subscribe,
    start: (modeId) => inTurn(() => start(modeId)),
    startList: (modeId, list) => inTurn(() => (listOn() ? start(modeId, list) : Promise.resolve())),
    async listModes(list) {
      if (!listOn()) return [];
      const ids = new Set(list);
      const can: string[] = [];
      // One mode after another, so the modes draw from the random source in turn.
      for (const mode of modes.filter(listable)) {
        await takeTurns();
        const eligible = eligibleInGames(
          await entries.eligibleOfKind(mode.entryKind, mode.alsoAsks),
        );
        if (canPlanList(mode, eligible, ids)) can.push(mode.id);
      }
      return can;
    },
    canStartList(list) {
      if (!listOn()) return false;
      const ids = new Set(list);
      const inList = ofGames(entries.eligibleAmong([...ids]));
      let unread = false;
      for (const mode of modes.filter(listable)) {
        const kinds: readonly AskableKind[] = [mode.entryKind, ...(mode.alsoAsks ?? [])];
        const asked = inList.filter(
          (entry) => kinds.includes(entry.kind) && (mode.asks?.(entry, edition) ?? true),
        );
        if (asked.length < LIST_GAME_MIN) continue;
        const eligible = entries.eligibleOfKindNow(mode.entryKind, mode.alsoAsks);
        if (eligible === undefined) unread = true;
        else if (canPlanList(mode, eligibleInGames(eligible), ids)) return true;
      }
      return unread ? undefined : false;
    },
    answer: (given: GivenAnswer) => moves.answer(given),
    next: () => inTurn(() => moves.next()),
    pause: () =>
      inTurn(() => {
        time.pause();
        return Promise.resolve();
      }),
    resume: () =>
      inTurn(() => {
        time.resume();
        return Promise.resolve();
      }),
    openLetter() {
      moves.openLetter();
    },
    waitFor(done) {
      moveOn.waitFor(done);
    },
    hold() {
      const holdsMoveOn = moveOn.hold();
      let holdsClock: (() => void) | undefined;
      // In turn with the moves, as a pause is, so no move writes over the stopped clock.
      void inTurn(() => {
        holdsClock = time.hold();
        return Promise.resolve();
      });
      let released = false;
      return () => {
        if (released) return;
        released = true;
        void inTurn(() => {
          holdsClock?.();
          holdsMoveOn();
          return Promise.resolve();
        });
      };
    },
    leave() {
      moves.leave();
    },
    readAgain: () => inTurn(() => offers.readBest()),
  };
}
