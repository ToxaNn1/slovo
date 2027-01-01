import type { Edition } from '../edition/edition';
import { createInTurn, createSubscribers } from '../in-turn';
import type { ReadsAgain } from '../read-again';
import type { Subject } from '../subject';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { Flashcards } from './flashcards';
import type { Game } from './game';
import { insteadOf, type InsteadOfMode } from './game-offers';
import type { GameModeOffer } from './game-state';

const { gameHubChoice, gameRulesSeen } = userStateRecords;

/** The id of Flashcards' row on the hub, beside the ids of the Game Modes. */
export const FLASHCARDS_ROW = 'flashcards';

/**
 * The row the reader chose on this visit of the hub. One for the app run, as
 * the Visit is, so a composition that reopens under the open hub draws the
 * same card chosen, one that can't start too.
 */
export interface GameHubPick {
  row: string | undefined;
}

/** A visit of the hub with no row chosen yet. */
export const createGameHubPick = (): GameHubPick => ({ row: undefined });

/** The hub as it stands. A row is a Game Mode's id, or `FLASHCARDS_ROW`. */
export interface GameHubState {
  /**
   * The row chosen: the one chosen on this visit while on offer; else the one
   * kept from an earlier visit while it can start; else the first mode that
   * can start, or the first on offer while none can. None on an empty hub.
   */
  readonly chosen: string | undefined;
  /** Whether the reader chose that row on this visit, which a Game started from the hub ends. */
  readonly picked: boolean;
  /** Flashcards' row; none with their Feature Switch off. Until they are counted they are taken to start. */
  readonly flashcards: { readonly canStart: boolean } | undefined;
  /** The rows whose rules were read on this device, Flashcards' guide among them. */
  readonly rulesSeen: ReadonlySet<string>;
}

/** What the toast says of a row that did not start: Flashcards' need of Words, or a mode and the one to play instead. */
export type GameHubToast =
  | { readonly of: 'flashcards' }
  | ({ readonly of: 'mode'; readonly modeId: string } & InsteadOfMode);

/** What «Грати» on a row did. */
export type GameHubPlay =
  | { readonly kind: 'started' }
  /** The mode's rules come first: `seeRules` once they are read, then `play` again. */
  | { readonly kind: 'rules' }
  /** Nothing started; no toast for a mode while the `gameModeToast` Feature Switch is off. */
  | { readonly kind: 'refused'; readonly toast: GameHubToast | undefined };

/**
 * The hub of the Games: which row is chosen and what «Грати» on it does. It
 * stands over the Game, whose modes on offer are its rows, and Flashcards.
 * The choice and the rules read are kept on this device; one the device can't
 * keep lasts as long as the composition, and the call rejects for the shell to log.
 */
export interface GameHub {
  /** The hub as it stands; the same object until something changes. */
  readonly state: GameHubState;
  /**
   * Calls `listener` after each change of the state. Returns the call that
   * stops it. The first one has Flashcards counted, so a launch that never
   * shows the hub never counts them.
   */
  subscribe(listener: () => void): () => void;
  /** Chooses the row at once, and keeps it for the next visits. */
  choose(row: string): Promise<void>;
  /**
   * «Грати» on the row. `rules` says whether the Edition has rules for it,
   * which come before its first Game on the device. A start that fails is
   * reported and refused, as one short of Entries is.
   */
  play(row: string, { rules }: { rules: boolean }): Promise<GameHubPlay>;
  /** The reader read the row's rules: at once, and on the device for good. */
  seeRules(row: string): Promise<void>;
}

/** Opens the hub over the Game and Flashcards, for the Core composition, once per app session. */
export async function openGameHub({
  edition,
  game,
  flashcards,
  userState,
  eligibility,
  pick,
  reportError,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  game: Pick<Game, 'state' | 'subscribe' | 'start'>;
  flashcards: Pick<Flashcards, 'state' | 'canStart' | 'start'>;
  userState: Pick<UserState, 'read' | 'list' | 'write'>;
  eligibility: Pick<Subject<void>, 'subscribe'>;
  pick: GameHubPick;
  reportError: (error: unknown) => void;
}): Promise<GameHub & ReadsAgain> {
  const subscribers = createSubscribers();
  const inTurn = createInTurn();
  const flashcardsOn = edition.isFeatureEnabled('flashcards');

  let kept = await userState.read(gameHubChoice);
  /** Whether `kept` was chosen here, so it is newer than what the device holds. */
  let choseHere = false;
  let rulesSeen: ReadonlySet<string> = new Set((await userState.list(gameRulesSeen)).keys());
  let flashcardsCanStart = true;

  function chosenRow(): string | undefined {
    const { modes } = game.state;
    const onOffer = (row: string | undefined) =>
      row === FLASHCARDS_ROW ? flashcardsOn : modes.some(({ modeId }) => modeId === row);
    const canStart = (row: string | undefined) =>
      row === FLASHCARDS_ROW
        ? flashcardsOn && flashcardsCanStart
        : modes.some((offer) => offer.modeId === row && offer.canStart);
    if (onOffer(pick.row)) return pick.row;
    if (canStart(kept)) return kept;
    return (modes.find((offer) => offer.canStart) ?? modes[0])?.modeId;
  }

  function stateNow(): GameHubState {
    const chosen = chosenRow();
    return {
      chosen,
      picked: pick.row !== undefined && chosen === pick.row,
      flashcards: flashcardsOn ? { canStart: flashcardsCanStart } : undefined,
      rulesSeen,
    };
  }
  let state = stateNow();

  /** Works the state out again, and tells of it only when it changed; says whether it did. */
  function follow(): boolean {
    const next = stateNow();
    if (
      next.chosen === state.chosen &&
      next.picked === state.picked &&
      next.flashcards?.canStart === state.flashcards?.canStart &&
      next.rulesSeen === state.rulesSeen
    ) {
      return false;
    }
    state = next;
    subscribers.tell();
    return true;
  }

  // The Game tells the hub first, so a screen never draws new offers over an old choice.
  game.subscribe(() => {
    const { current } = game.state;
    // A List Game plays over its list in Saved, and the visit goes on.
    if (current !== undefined && current.list === undefined) pick.row = undefined;
    follow();
  });

  /** Whether the hub was shown, so Flashcards are counted again as eligibility changes. */
  let counting = false;
  let lastCount = 0;
  async function countFlashcards(): Promise<void> {
    if (!counting || !flashcardsOn) return;
    lastCount += 1;
    const mine = lastCount;
    const canStart = await flashcards.canStart();
    // A count asked for later knows better.
    if (mine !== lastCount) return;
    flashcardsCanStart = canStart;
    follow();
  }
  eligibility.subscribe(countFlashcards);

  async function playFlashcards(): Promise<GameHubPlay> {
    const before = flashcards.state;
    await flashcards.start().catch(reportError);
    const started = flashcards.state !== undefined && flashcards.state !== before;
    return started ? { kind: 'started' } : { kind: 'refused', toast: { of: 'flashcards' } };
  }

  async function playMode(offer: GameModeOffer, rules: boolean): Promise<GameHubPlay> {
    const { modeId } = offer;
    // The offers as the reader saw them at the tap.
    const { modes } = game.state;
    if (offer.canStart) {
      if (rules && !rulesSeen.has(modeId)) return { kind: 'rules' };
      await game.start(modeId).catch(reportError);
      // An offer planned before the Entries went short starts no Game.
      if (game.state.current !== undefined) return { kind: 'started' };
    }
    const toast = edition.isFeatureEnabled('gameModeToast')
      ? ({ of: 'mode', modeId, ...insteadOf(offer, modes) } as const)
      : undefined;
    return { kind: 'refused', toast };
  }

  return {
    get state() {
      return state;
    },
    subscribe(listener) {
      const stop = subscribers.subscribe(listener);
      if (!counting) {
        counting = true;
        countFlashcards().catch(reportError);
      }
      return stop;
    },
    choose(row) {
      pick.row = row;
      kept = row;
      choseHere = true;
      follow();
      return inTurn(() => userState.write(gameHubChoice.change(row)));
    },
    async play(row, { rules }) {
      if (row === FLASHCARDS_ROW) return playFlashcards();
      const offer = game.state.modes.find(({ modeId }) => modeId === row);
      if (offer === undefined) throw new Error(`No Game Mode «${row}» is on offer`);
      return playMode(offer, rules);
    },
    seeRules(row) {
      if (!rulesSeen.has(row)) rulesSeen = new Set([...rulesSeen, row]);
      follow();
      return inTurn(() => userState.write(gameRulesSeen.record(row).change(true)));
    },
    readAgain: () =>
      inTurn(async () => {
        const choice = await userState.read(gameHubChoice);
        const seen = await userState.list(gameRulesSeen);
        if (!choseHere) kept = choice;
        if ([...seen.keys()].some((row) => !rulesSeen.has(row))) {
          rulesSeen = new Set([...rulesSeen, ...seen.keys()]);
        }
        return follow();
      }),
  };
}
