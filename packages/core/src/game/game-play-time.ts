import type { Clock, Schedule } from '../ports';
import type { GameSession } from './game-session';
import { inPlay } from './game-state';
import { createGameClock, type GameClock } from './game-time';
import type { GameTime, PlayingGame } from './round-machine';

/**
 * The play time of a timed Game: its clock, stopped while its answered Round
 * shows, while the app is in the background and while the Game is held,
 * which ends the Game once it has run out.
 */
export interface PlayTime extends Pick<GameClock, 'run' | 'stop' | 'isOut'> {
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
}: {
  clock: Pick<Clock, 'now'>;
  schedule: Schedule | undefined;
  session: GameSession;
  /** Told once the clock that `ran` started has run out. */
  timeUp: (ran: GameTime) => void;
}): PlayTime {
  /** Whether the app is in the background, where the clock of a timed Game stays stopped. */
  let away = false;
  /** How many holds keep the clock of a timed Game stopped. */
  let held = 0;
  const stopped = () => away || held > 0;

  const time = createGameClock({ clock, schedule, timeUp });

  function stop(): void {
    const game = session.state.current;
    if (game === undefined || !inPlay(game)) return;
    const paused = time.paused(game.time);
    if (paused !== undefined) session.changeCurrent({ ...game, time: paused });
  }

  function run(): void {
    if (stopped()) return;
    const game = session.state.current;
    if (game?.status !== 'playing') return;
    const resumed = time.resumed(game.time);
    if (resumed !== undefined) session.changeCurrent({ ...game, time: resumed });
  }

  return {
    run: (left) => time.run(left),
    stop: () => {
      time.stop();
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
