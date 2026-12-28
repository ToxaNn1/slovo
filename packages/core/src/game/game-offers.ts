import type { Entries, KindRefusal } from '../entries/entries';
import type { OwnWords } from '../own-words/own-words';
import type { Schedule } from '../ports';
import type { GameAwards } from './game-awards';
import type { GameMode } from './game-mode';
import type { GameSession, InTurn } from './game-session';
import { inPlay, type GameModeOffer, type OfferedBest } from './game-state';
import type { GameRecords } from './game-xp';
import { createOfferPlanning } from './offer-planning';
import { eligibleInGames } from '../entries/in-games';
import { askedAfter, replanRounds } from './round-machine';
import { roundLimitOf, type RoundPlan, type RoundPlannerInTurns } from './round-plan';

/** Whether two offers say the same, field by field, their Best results included. */
const sameOffer = (one: GameModeOffer, other: GameModeOffer | undefined) => {
  if (other === undefined) return false;
  const theirs = new Map<string, unknown>(Object.entries(other));
  return (
    Object.keys(one).length === theirs.size &&
    Object.entries(one).every(([key, value]) =>
      key === 'best'
        ? one.best?.result === other.best?.result && one.best?.of === other.best?.of
        : theirs.get(key) === value,
    )
  );
};

export const sameOffers = (one: readonly GameModeOffer[], other: readonly GameModeOffer[]) =>
  one.length === other.length && one.every((offer, index) => sameOffer(offer, other[index]));

/** A mode's Best result as its offer says it, out of the mode's Round limit when it has one. */
export function offeredBest(mode: GameMode, result: number): OfferedBest {
  const of = roundLimitOf(mode);
  return of === undefined ? { result } : { result, of };
}

/** What every offer of a Game Mode says: its id, kind, group and Best result, if any. */
const offeredMode = (mode: GameMode, best: number | undefined) => ({
  modeId: mode.id,
  entryKind: mode.entryKind,
  group: mode.group,
  ...(best === undefined ? {} : { best: offeredBest(mode, best) }),
});

/** The offer of a Game Mode: it can start when it can make its Rounds. */
export const offerOf = (
  mode: GameMode,
  plan: RoundPlan,
  best: number | undefined,
): GameModeOffer =>
  'rounds' in plan
    ? { ...offeredMode(mode, best), canStart: true }
    : { ...offeredMode(mode, best), canStart: false, refusal: plan.refusal };

/** The offers of the modes as the Game opens: each still planned. */
export const plannedOffers = (
  modes: readonly GameMode[],
  bestResults: Readonly<Partial<Record<string, number>>>,
): GameModeOffer[] =>
  modes.map((mode) => ({
    ...offeredMode(mode, bestResults[mode.id]),
    canStart: false,
    planning: true,
  }));

/**
 * The Core's own modes to suggest instead of a mode that can't start, the
 * first before the next: «Наголос», then «Пари».
 */
const SUGGESTED_FIRST = 'stress';
const SUGGESTED_NEXT = 'pairs';

/** What the hub says of a mode on offer that can't start. */
export interface InsteadOfMode {
  /**
   * The refusal whose reason is the reader's own Mix, such as Corrections out
   * of it; none when the mode is short of Entries or still planned.
   */
  readonly mixRefusal: KindRefusal | undefined;
  /**
   * The Game Mode to suggest instead, and whether it is the one the Core
   * suggests first, which the hub says in its own words.
   */
  readonly suggested: { readonly modeId: string; readonly first: boolean };
}

/**
 * Why the mode on offer can't start, as far as the reader's Mix is the
 * reason, and the mode to suggest instead: the Core's first suggestion while
 * it can start; else its next one while it can, else the first on offer that
 * can. While none can start it is the next suggestion while on offer, else
 * another mode on offer, the mode itself when it is the only one.
 */
export function insteadOf(offer: GameModeOffer, offers: readonly GameModeOffer[]): InsteadOfMode {
  const mixRefusal =
    'refusal' in offer && offer.refusal !== 'too-few-entries' ? offer.refusal : undefined;
  const startable = offers.filter(({ canStart }) => canStart);
  const named = (among: readonly GameModeOffer[], id: string) =>
    among.find(({ modeId }) => modeId === id)?.modeId;
  const first = named(startable, SUGGESTED_FIRST);
  if (first !== undefined) return { mixRefusal, suggested: { modeId: first, first: true } };
  const modeId =
    named(startable, SUGGESTED_NEXT) ??
    startable[0]?.modeId ??
    named(offers, SUGGESTED_NEXT) ??
    offers.find(({ modeId: other }) => other !== offer.modeId)?.modeId ??
    offer.modeId;
  return { mixRefusal, suggested: { modeId, first: false } };
}

/** The Game Modes on offer, kept planned as eligibility, the day and the Progress change. */
export interface GameOffers {
  /**
   * Plans the modes on offer, once the composition is open and again after
   * each hide, restore or Mix change, and builds the Rounds still to come of the Game in
   * play anew, so an Entry hidden or taken out of the Mix meanwhile never
   * comes up. The Rounds shown so far stay; when the mode can't make the
   * rest, they stay as they were.
   */
  followEligibility(): Promise<void>;
  /**
   * Plans the offers in the background, in turn with the Game's other
   * changes: the offers keep saying they are still planned until the next
   * day turned to, return, hide, restore or Mix change, should every try fail.
   */
  plan(): void;
  /**
   * After a change of the Own Words, plans the Rounds still to come of the
   * Game in play anew when one of them asks an Own Word that is deleted,
   * edited or out of the Games now. The grid shown stays.
   */
  followOwnWords(): void;
  /** After a Progress reset, reads each mode's Best result again, which is none until a Game after it. */
  followReset(): Promise<void>;
  /** Reads each mode's Best result again, as kept now; resolves to whether any changed. */
  readBest(): Promise<boolean>;
}

export function createGameOffers({
  modes,
  entries,
  planInTurns,
  takeTurns,
  ownWords,
  awards,
  xp,
  schedule,
  session,
  inTurn,
}: {
  modes: readonly GameMode[];
  entries: Pick<Entries, 'eligibleOfKind'>;
  /** Plans the offers, with no Own Word. */
  planInTurns: RoundPlannerInTurns;
  /** Gives the app its turn between the steps of planning, which reads the whole pack. */
  takeTurns: () => Promise<void>;
  ownWords: Pick<OwnWords, 'shownIn'>;
  awards: Pick<GameAwards, 'bestResults'>;
  xp: Pick<GameRecords, 'resetMarker'>;
  schedule: Schedule | undefined;
  session: GameSession;
  inTurn: InTurn;
}): GameOffers {
  async function followEligibility(): Promise<void> {
    // Each mode with the eligible Entries of its kind, read afresh.
    const read: { mode: GameMode; eligible: ReturnType<typeof eligibleInGames> }[] = [];
    for (const mode of modes) {
      await takeTurns();
      const eligible = eligibleInGames(await entries.eligibleOfKind(mode.entryKind, mode.alsoAsks));
      read.push({ mode, eligible });
    }
    // Planned one after another, so the modes draw from the random source in turn.
    const offers: GameModeOffer[] = [];
    for (const { mode, eligible } of read) {
      const plan = await planInTurns(mode, eligible);
      offers.push(offerOf(mode, plan, session.state.bestResults[mode.id]));
    }
    if (!sameOffers(offers, session.state.modes)) {
      session.change({ ...session.state, modes: offers });
    }
    const game = session.state.current;
    const eligible = read.find(({ mode }) => mode.id === game?.modeId)?.eligible;
    const { played } = session;
    if (played !== undefined && game !== undefined && inPlay(game) && eligible !== undefined) {
      session.played = { ...played, plan: replanRounds(played.rules, played.plan, game, eligible) };
    }
  }

  function followOwnWords(): void {
    const { played, state } = session;
    const game = state.current;
    if (played === undefined || game === undefined || !inPlay(game)) return;
    const shown = new Map(ownWords.shownIn('games').map((word) => [word.ownWordId, word]));
    const stale = askedAfter(played.plan, game).some((asked) => {
      if (asked.kind !== 'ownWord') return false;
      const now = shown.get(asked.ownWordId);
      return now?.text !== asked.text || now.meaning !== asked.meaning;
    });
    if (!stale) return;
    const { rules, plan: rounds } = played;
    session.played = { ...played, plan: replanRounds(rules, rounds, game, rounds.eligible) };
  }

  const unplanned = () => session.state.modes.some((offer) => 'planning' in offer);

  const plan = createOfferPlanning({
    schedule,
    unplanned,
    plan: () =>
      inTurn(async () => {
        // A hide, a restore or a Mix change may have planned them meanwhile.
        if (unplanned()) await followEligibility();
      }),
  });

  let resetFollowed = xp.resetMarker?.id;
  async function followReset(): Promise<void> {
    if (xp.resetMarker?.id === resetFollowed) return;
    resetFollowed = xp.resetMarker?.id;
    await readBest();
  }

  /** Reads the Best results again; resolves to whether any changed. */
  async function readBest(): Promise<boolean> {
    const bestResults = await awards.bestResults(modes);
    const { state } = session;
    const ids = new Set([...Object.keys(bestResults), ...Object.keys(state.bestResults)]);
    if ([...ids].every((id) => bestResults[id] === state.bestResults[id])) return false;
    session.change({
      ...state,
      bestResults,
      modes: state.modes.map((offer) => {
        const mode = modes.find(({ id }) => id === offer.modeId);
        if (mode === undefined) return offer;
        const next = { ...offer, ...offeredMode(mode, bestResults[mode.id]) };
        if (bestResults[mode.id] === undefined) delete next.best;
        return next;
      }),
    });
    return true;
  }

  return { followEligibility, followOwnWords, plan, followReset, readBest };
}
