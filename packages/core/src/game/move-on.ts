import type { Schedule } from '../ports';
import { showsBanner } from './answer-forms';
import type { GameStatus, PlayingGame, Round } from './round-machine';

/**
 * How long the answer banner shows before the Game moves on by itself, in
 * milliseconds: after a right and a wrong answer, and in a
 * Game Mode with a time limit, whose clock stops under it. A wrong answer in
 * a Game with no time limit keeps its banner, with the right answer, until
 * «Далі». A tap on the banner moves the Game on sooner in either.
 */
const ANSWER_BANNER_DELAYS = {
  untimed: { right: 950, wrong: undefined },
  timed: { right: 550, wrong: 3000 },
} as const;

/**
 * The answer banner of the Game's Round, the one verdict the shell reads:
 * `ahead` while the Round's Answer Form answers with one, so the shell keeps
 * its room from the Round's start; `shown` over an answered Round, which
 * either moves on by itself `after` its delay or waits for «Далі»; `none`
 * for a pair of a pairs grid or an answered Round with no banner, which
 * waits for «Далі».
 */
export type AnswerBanner =
  | { readonly at: 'none' }
  | { readonly at: 'ahead' }
  | { readonly at: 'shown'; readonly movesOn: 'by-itself'; readonly after: number }
  | { readonly at: 'shown'; readonly movesOn: 'on-next' };

/** The verdict on the answer banner of the Game's Round, see `AnswerBanner`. */
export function answerBanner(game: {
  readonly status: GameStatus;
  readonly banner?: boolean;
  readonly timeLimit?: number;
  readonly answered?: { readonly kind: 'right' | 'wrong' };
  readonly round: Pick<Round, 'form'>;
}): AnswerBanner {
  if (game.status !== 'answered') return showsBanner(game.round) ? { at: 'ahead' } : { at: 'none' };
  if (game.banner !== true || game.answered === undefined) return { at: 'none' };
  const after =
    ANSWER_BANNER_DELAYS[game.timeLimit === undefined ? 'untimed' : 'timed'][game.answered.kind];
  return after === undefined
    ? { at: 'shown', movesOn: 'on-next' }
    : { at: 'shown', movesOn: 'by-itself', after };
}

/** The move on from an answered Round by itself, as its answer banner shows. */
export interface MoveOn {
  /**
   * With the answer banner on, moves the Game on from the answered Round by
   * itself once its delay, if it has one, has passed and what the screen
   * waits for has come. A Round answered with no banner, such as a pair of a
   * pairs grid, waits for «Далі».
   */
  later(shown: PlayingGame): void;
  /** Has the move on to come wait for `done` as well as its delay; nothing with none to come. */
  waitFor(done: Promise<unknown>): void;
  /**
   * Holds every move on, the one to come and those after, until the call it
   * returns releases it; a second call of that changes nothing.
   */
  hold(): () => void;
  /** Cancels the move on to come, if any. */
  stop(): void;
}

/**
 * Makes the move on of the Game. `moveOn` is told the answered Game the
 * delay was for, to go on from unless the Game moved on, ended or was left
 * since. Without a schedule nothing moves the Game on.
 */
export function createMoveOn({
  schedule,
  moveOn,
}: {
  schedule: Schedule | undefined;
  moveOn: (shown: PlayingGame) => Promise<void>;
}): MoveOn {
  /** Cancels the move on from the answered Round, scheduled as its banner shows. */
  let cancel: (() => void) | undefined;
  /** What the move on from the answered Round waits for besides its delay, such as VoiceOver. */
  let waits: Promise<unknown>[] = [];
  /** The holds not yet released, which every move on waits for. */
  const holds = new Set<Promise<void>>();

  async function settled(waited: readonly Promise<unknown>[]): Promise<void> {
    await Promise.allSettled(waited);
    while (holds.size > 0) await Promise.allSettled(holds);
  }

  function stop(): void {
    cancel?.();
    cancel = undefined;
    waits = [];
  }

  return {
    later(shown) {
      const banner = answerBanner(shown);
      if (schedule === undefined || banner.at !== 'shown' || banner.movesOn !== 'by-itself') return;
      stop();
      cancel = schedule(() => {
        const waited = waits;
        cancel = undefined;
        waits = [];
        void settled(waited)
          .then(() => moveOn(shown))
          .catch(() => undefined);
      }, banner.after);
    },
    waitFor(done) {
      if (cancel !== undefined) waits.push(done);
    },
    hold() {
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.add(held);
      return () => {
        holds.delete(held);
        release();
      };
    },
    stop,
  };
}
