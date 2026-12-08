import type { Analytics } from '../analytics/analytics';
import { trackPick, type PickAnswered } from '../analytics/pick-answered';
import type { Clock } from '../ports';
import { countsAsWon, type GameOver } from './game-state';
import type { PlayingGame } from './round-machine';

/** The analytics events of a Game (ADR 0068): started, finished, abandoned and each pick answered. */
export interface GameAnalytics {
  /** A Game started in the mode, from now by the clock. */
  started(modeId: string): void;
  /** The Game just over, with its right answers. */
  finished(over: GameOver, right: number): void;
  /** The Game in play left before its end. */
  abandoned(game: PlayingGame): void;
  /** A pick Round of the Game answered. */
  pickAnswered(pick: PickAnswered): void;
}

export function createGameAnalytics({
  clock,
  analytics,
}: {
  clock: Pick<Clock, 'now'>;
  analytics: Pick<Analytics, 'track'> | undefined;
}): GameAnalytics {
  /** When the Game in play started, by the clock. */
  let startedAt = clock.now();

  /** The whole seconds the clock has run since `from`. */
  const secondsSince = (from: Date) => Math.round((clock.now().getTime() - from.getTime()) / 1000);

  return {
    started(modeId) {
      startedAt = clock.now();
      void analytics?.track('gameStarted', { mode: modeId }).catch(() => undefined);
    },
    finished(over, right) {
      void analytics
        ?.track('gameFinished', {
          mode: over.modeId,
          durationSeconds: secondsSince(startedAt),
          right,
          played: over.played.length,
          // Analytics keeps its two results: a Game whose time is up counts as won.
          status: countsAsWon(over) ? 'won' : 'lost',
        })
        .catch(() => undefined);
    },
    abandoned(game) {
      void analytics
        ?.track('gameAbandoned', {
          mode: game.modeId,
          durationSeconds: secondsSince(startedAt),
          played: game.played.length,
        })
        .catch(() => undefined);
    },
    pickAnswered(pick) {
      trackPick(analytics, pick);
    },
  };
}
