import type { Clock, Schedule } from '../ports';
import type { GameSession } from './game-session';
import { inPlay } from './game-state';
import { createGameClock, type GameClock } from './game-time';
import type { GameTime, PlayingGame } from './round-machine';

/**
 * The play time of a timed Game: its clock, stopped while its answered Round
 * shows, while the app is in the background and while the Game is held,
 * which ends the Game once it has run out; and the countdown before a Game,
 * stopped the same way, which starts its clock once it ends.
 */
export interface PlayTime extends Pick<GameClock, 'run' | 'isOut'> {
  /** Cancels the scheduled end of the play time and of the countdown, if any. */
  stop(): void;
  /**
   * The countdown run for `left` milliseconds, its end scheduled in place of
   * any before; stopped from the start while the app is away or the Game held.
   */
  count(left: number): GameTime;
  /**
   * The Game with `cost` milliseconds taken from its play time, none below
   * 0: from what is left while its clock stands, as under its answer banner,
   * or from its end while it runs. Nothing changes in a Game with no time.
   */
  lose(game: PlayingGame, cost: number): PlayingGame;
  /**
   * The Game with the clock of its play time stopped while its answered
   * Round shows, and run again as it moves on, unless the app is away: so
   * the answer banner takes no play time. Nothing changes in another Game.
   */
  clocked(game: PlayingGame): PlayingGame;
  /** Stops the clock of the timed Game in play while it runs, as the app goes to the background. */
  pause(): void;
  /** Runs the clock of the paused timed Game in play again, unless its answered Round shows or it is held. */
  resume(): void;
  /**
   * Stops the clock of the timed Game in play until the call it returns
   * releases it, which runs it again unless another hold, the app in the
   * background or the answered Round keeps it stopped; a second call of that
   * changes nothing.
   */
  hold(): () => void;
}

export function createPlayTime({
  clock,
  schedule,
  session,
  timeUp,
  countedDown,
}: {
  clock: Pick<Clock, 'now'>;
  schedule: Schedule | undefined;
  session: GameSession;
  /** Told once the clock that `ran` started has run out. */
  timeUp: (ran: GameTime) => void;
  /** Told once the countdown that `ran` started has ended. */
  countedDown: (ran: GameTime) => void;
}): PlayTime {
  /** Whether the app is in the background, where the clock of a timed Game stays stopped. */
  let away = false;
  /** How many holds keep the clock of a timed Game stopped. */
  let held = 0;
  const stopped = () => away || held > 0;

  const time = createGameClock({ clock, schedule, timeUp });
  const countdown = createGameClock({ clock, schedule, timeUp: countedDown });

  function stop(): void {
    const game = session.state.current;
    if (game === undefined || !inPlay(game)) return;
    if (game.countdown !== undefined) {
      const paused = countdown.paused(game.countdown);
      if (paused !== undefined) session.changeCurrent({ ...game, countdown: paused });
      return;
    }
    const paused = time.paused(game.time);
    if (paused !== undefined) session.changeCurrent({ ...game, time: paused });
  }

  function run(): void {
    if (stopped()) return;
    const game = session.state.current;
    if (game?.status !== 'playing') return;
    if (game.countdown !== undefined) {
      const resumed = countdown.resumed(game.countdown);
      if (resumed !== undefined) session.changeCurrent({ ...game, countdown: resumed });
      return;
    }
    const resumed = time.resumed(game.time);
    if (resumed !== undefined) session.changeCurrent({ ...game, time: resumed });
  }

  return {
    run: (left) => time.run(left),
    stop: () => {
      time.stop();
      countdown.stop();
    },
    count: (left) => (stopped() ? { left, endsAt: undefined } : countdown.run(left)),
    lose(game, cost) {
      const { time: ran } = game;
      if (ran === undefined) return game;
      // A running clock stops first, its end scheduled again from what is left.
      const running = time.paused(ran);
      const left = Math.max(0, (running ?? ran).left - cost);
      return {
        ...game,
        time: running === undefined ? { left, endsAt: undefined } : time.run(left),
      };
    },
    isOut: (ran) => time.isOut(ran),
    clocked(game) {
      if (game.time === undefined) return game;
      const changed =
        game.status === 'answered'
          ? time.paused(game.time)
          : stopped()
            ? undefined
            : time.resumed(game.time);
      return changed === undefined ? game : { ...game, time: changed };
    },
    pause() {
      away = true;
      stop();
    },
    resume() {
      away = false;
      run();
    },
    hold() {
      held += 1;
      stop();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        held -= 1;
        run();
      };
    },
  };
}
