import type { createInTurn } from '../in-turn';
import type { CurrentGame, GameState } from './game-state';
import type { RoundRules, RoundsPlan } from './round-machine';

/** Makes a change of the Game after the ones asked before it, so two changes never overlap. */
export type InTurn = ReturnType<typeof createInTurn>;

/** The rules of the Game in play, or just over, and the Rounds planned for it. */
export interface PlayedRounds {
  readonly rules: RoundRules;
  readonly plan: RoundsPlan;
}

/**
 * What the parts of the Game share: the Game as it stands, the Rounds of the
 * Game in play, and the changes that tell the Game's subscribers.
 */
export interface GameSession {
  /** The Game as it stands. A change never edits it: it makes a new one. */
  readonly state: GameState;
  /** The Rounds of the Game in play, or just over; none on the mode screen. */
  played: PlayedRounds | undefined;
  /** Makes `next` the Game as it stands and tells the subscribers. */
  change(next: GameState): void;
  /** Changes the Game in play, or just over, alone. */
  changeCurrent(current: CurrentGame | undefined): void;
}

export function createGameSession(initial: GameState, tell: () => void): GameSession {
  let state = initial;
  const change = (next: GameState) => {
    state = next;
    tell();
  };
  return {
    get state() {
      return state;
    },
    played: undefined,
    change,
    changeCurrent(current) {
      change({ ...state, current });
    },
  };
}
