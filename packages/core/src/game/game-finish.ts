import type { GameAnalytics } from './game-analytics';
import type { GameAwards, RoundAward } from './game-awards';
import type { GameMode } from './game-mode';
import { offeredBest } from './game-offers';
import type { GameSession } from './game-session';
import { countsAsWon, onTarget, type GameEnd, type GameOver } from './game-state';
import type { EndedGame, PlayingGame } from './round-machine';

/**
 * How a Game just over ended, by its status: its last Life lost, its time up,
 * or its Round limit reached; at least 60% of the answers right is on target.
 */
function endOf(ended: EndedGame, counts: Omit<GameEnd, 'kind' | 'onTarget'>): GameEnd {
  if (!countsAsWon(ended)) return { kind: 'lives-over', ...counts };
  return {
    kind: ended.status === 'time-up' ? 'time-up' : 'finished',
    onTarget: onTarget(counts),
    ...counts,
  };
}

/**
 * Ends the Game with what its awards came to, written before it shows, so
 * a failed write changes nothing. A Game left during the write stays left.
 */
export type FinishGame = (
  game: PlayingGame,
  ended: EndedGame,
  lastRound?: RoundAward,
) => Promise<void>;

export function createFinishGame({
  modes,
  awards,
  analytics,
  session,
}: {
  modes: readonly GameMode[];
  awards: Pick<GameAwards, 'finish' | 'finishList'>;
  analytics: Pick<GameAnalytics, 'finished'>;
  session: GameSession;
}): FinishGame {
  return async function finish(game, ended, lastRound) {
    // A List Game keeps no Best result: it beats none, whatever it scores.
    const before = ended.list === undefined ? session.state.bestResults[ended.modeId] : undefined;
    const {
      right,
      beaten,
      xp: earned,
    } = ended.list === undefined
      ? await awards.finish(ended, before, lastRound)
      : await awards.finishList(ended, lastRound);
    // «НОВИЙ РЕКОРД!» only over a Best result the mode had before: a mode's first Game sets one but beats none (owner, 08.12).
    const newBest = before !== undefined && right > before;
    const over: GameOver = {
      ...ended,
      end: endOf(ended, { played: ended.played.length, right, xp: earned, newBest }),
    };
    analytics.finished(over, right);
    const mode = beaten ? modes.find(({ id }) => id === over.modeId) : undefined;
    const { state } = session;
    session.change({
      ...state,
      modes: state.modes.map((offer) =>
        offer.modeId === mode?.id ? { ...offer, best: offeredBest(mode, right) } : offer,
      ),
      current: state.current === game ? over : state.current,
      bestResults: beaten ? { ...state.bestResults, [over.modeId]: right } : state.bestResults,
    });
  };
}
