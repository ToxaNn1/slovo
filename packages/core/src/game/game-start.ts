import type { Entries } from '../entries/entries';
import type { TextComparison } from '../text/text-comparison';
import type { GameAnalytics } from './game-analytics';
import type { GameAwards } from './game-awards';
import type { GameEdition, GameMode } from './game-mode';
import { offerOf, sameOffers } from './game-offers';
import type { PlayTime } from './game-play-time';
import type { GameSession } from './game-session';
import type { MoveOn } from './move-on';
import { firstGame, type RoundRules, type RoundsPlan } from './round-machine';
import type { RoundPlanner } from './round-plan';

/** How many Lives a Game starts with, in a Game Mode that sets no Lives of its own. */
export const GAME_LIVES = 3;

/** The Lives a Game in the mode starts with; none in a mode without Lives. */
function livesOf({ lives = GAME_LIVES }: GameMode): number | undefined {
  return lives === 'none' ? undefined : lives;
}

/** The time limit of a Game in the mode, read at its start; none in a mode without one. */
const timeLimitOf = ({ timeLimit }: GameMode, edition: GameEdition): number | undefined =>
  typeof timeLimit === 'function' ? timeLimit(edition) : timeLimit;

/**
 * Starts a new Game in the mode, in place of any Game there is. When the
 * mode can't start, no Game starts, the mode screen shows and the mode's
 * offer says why, as it did before.
 */
export type StartGame = (modeId: string) => Promise<void>;

export function createStartGame({
  edition,
  comparison,
  entries,
  modes,
  planRounds,
  banner,
  awards,
  analytics,
  time,
  moveOn,
  session,
}: {
  edition: GameEdition;
  comparison: TextComparison;
  entries: Pick<Entries, 'eligibleOfKind'>;
  modes: readonly GameMode[];
  planRounds: RoundPlanner;
  /** Whether an answered Round shows its answer banner, which moves the Game on by itself. */
  banner: boolean;
  awards: Pick<GameAwards, 'start'>;
  analytics: Pick<GameAnalytics, 'started'>;
  time: Pick<PlayTime, 'run' | 'stop'>;
  moveOn: Pick<MoveOn, 'stop'>;
  session: GameSession;
}): StartGame {
  return async function start(modeId) {
    const mode = modes.find(({ id }) => id === modeId);
    if (mode === undefined) throw new Error(`No Game Mode «${modeId}» is on offer`);
    const eligible = await entries.eligibleOfKind(mode.entryKind, mode.alsoAsks);
    const plan = planRounds(mode, eligible);
    const { state } = session;
    // The offer says what the plan does already, unless the mode's fair Rounds hang on the draw.
    const offers = state.modes.map((offer) =>
      offer.modeId === modeId ? offerOf(mode, plan, state.bestResults[modeId]) : offer,
    );
    const modesNow = sameOffers(offers, state.modes) ? state.modes : offers;
    const rules: RoundRules = { mode, lives: livesOf(mode), planRounds, comparison, banner };
    const rounds: RoundsPlan = { rounds: 'rounds' in plan ? plan.rounds : [], eligible };
    const firstRound = firstGame(rules, rounds);
    session.played = firstRound && { rules, plan: rounds };
    time.stop();
    moveOn.stop();
    const timeLimit = timeLimitOf(mode, edition);
    const first =
      firstRound && timeLimit !== undefined
        ? { ...firstRound, timeLimit, time: time.run(timeLimit) }
        : firstRound;
    session.change({ ...session.state, modes: modesNow, current: first });
    if (first === undefined) return;
    awards.start();
    analytics.started(modeId);
  };
}
