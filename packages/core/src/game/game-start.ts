import type { AskableEntry, EligibleOfKind, Entries } from '../entries/entries';
import type { TextComparison } from '../text/text-comparison';
import type { GameAnalytics } from './game-analytics';
import type { GameAwards } from './game-awards';
import type { GameEdition, GameMode } from './game-mode';
import { offerOf, sameOffers } from './game-offers';
import type { PlayTime } from './game-play-time';
import type { GameSession } from './game-session';
import { eligibleInGames } from '../entries/in-games';
import type { MoveOn } from './move-on';
import { firstGame, type RoundRules, type RoundsPlan } from './round-machine';
import type { ListPlanner, RoundPlan, RoundPlanner, StartPlanner } from './round-plan';
import type { GameModeOffer } from './game-state';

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
 * Starts a new Game in the mode, in place of any Game there is; with a list,
 * a List Game of its Entries. When the mode can't start, no Game starts, the
 * mode screen shows and the mode's offer says why, as it did before; a List
 * Game that can't start changes nothing.
 */
export type StartGame = (modeId: string, list?: readonly string[]) => Promise<void>;

export function createStartGame({
  edition,
  comparison,
  entries,
  modes,
  planRounds,
  planStart,
  planList,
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
  /** Plans the Rounds of the Game at its start: the first at once, each later one when the Game reaches it. */
  planStart: StartPlanner;
  /** Plans the Rounds of a List Game. */
  planList: ListPlanner;
  /**
   * Whether an answered Round shows its answer banner, which moves the Game
   * on by itself; a mode's countdown, which ends by itself too, comes only
   * with it.
   */
  banner: boolean;
  awards: Pick<GameAwards, 'start'>;
  analytics: Pick<GameAnalytics, 'started'>;
  time: Pick<PlayTime, 'run' | 'stop' | 'count'>;
  moveOn: Pick<MoveOn, 'stop'>;
  session: GameSession;
}): StartGame {
  /**
   * The Rounds of the Game about to start, and what its offer says of them.
   * A mode its offer says can start builds its first Round at once and each
   * later one as the Game reaches it, so a start costs one Round; any other
   * plans them all first, to say why it can't start.
   */
  function startPlan(
    mode: GameMode,
    eligible: EligibleOfKind<AskableEntry>,
    offers: readonly GameModeOffer[],
  ): { offer: RoundPlan; rounds: RoundsPlan } {
    const ready = offers.some((offer) => offer.modeId === mode.id && offer.canStart);
    if (ready) {
      const later = planStart(mode, eligible);
      return 'refusal' in later
        ? { offer: later, rounds: { rounds: [], eligible } }
        : { offer: { rounds: [later.first] }, rounds: { rounds: [later.first], eligible, later } };
    }
    const plan = planRounds(mode, eligible);
    return { offer: plan, rounds: { rounds: 'rounds' in plan ? plan.rounds : [], eligible } };
  }

  /** Starts the Game whose rules and Rounds are planned, in place of any Game there is. */
  function begin(rules: RoundRules, rounds: RoundsPlan, modesNow: readonly GameModeOffer[]): void {
    const { mode } = rules;
    const firstRound = firstGame(rules, rounds);
    session.played = firstRound && { rules, plan: rounds };
    time.stop();
    moveOn.stop();
    const timeLimit = timeLimitOf(mode, edition);
    const countdown = banner ? mode.countdown : undefined;
    const timed =
      firstRound && timeLimit !== undefined
        ? {
            ...firstRound,
            timeLimit,
            // The clock waits for the countdown, if any.
            time:
              countdown === undefined
                ? time.run(timeLimit)
                : { left: timeLimit, endsAt: undefined },
          }
        : firstRound;
    const first =
      timed && countdown !== undefined ? { ...timed, countdown: time.count(countdown) } : timed;
    session.change({ ...session.state, modes: modesNow, current: first });
    if (first === undefined) return;
    awards.start();
    analytics.started(mode.id);
  }

  return async function start(modeId, list) {
    const mode = modes.find(({ id }) => id === modeId);
    if (mode === undefined) throw new Error(`No Game Mode «${modeId}» is on offer`);
    const eligible = eligibleInGames(await entries.eligibleOfKind(mode.entryKind, mode.alsoAsks));
    const { state } = session;
    if (list !== undefined) {
      const plan = planList(mode, eligible, new Set(list));
      if ('refusal' in plan) return;
      const rules: RoundRules = {
        mode: plan.mode,
        lives: livesOf(mode),
        planRounds,
        comparison,
        banner,
        list,
      };
      begin(rules, { rounds: plan.rounds, eligible }, state.modes);
      return;
    }
    const { offer, rounds } = startPlan(mode, eligible, state.modes);
    // The offer says what the plan does already, unless the mode's fair Rounds hang on the draw.
    const offers = state.modes.map((shown) =>
      shown.modeId === modeId ? offerOf(mode, offer, state.bestResults[modeId]) : shown,
    );
    const modesNow = sameOffers(offers, state.modes) ? state.modes : offers;
    begin({ mode, lives: livesOf(mode), planRounds, comparison, banner }, rounds, modesNow);
  };
}
