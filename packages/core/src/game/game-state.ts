import type { EntryKind } from '@slovo/contracts';

import type { GameHubGroup, GameModeRefusal } from './game-mode';
import type {
  EndedGame,
  GameInPlayStatus,
  GameOverStatus,
  GameStatus,
  PlayingGame,
} from './round-machine';

/**
 * Whether a Game over counts as won: one won at its Round limit and one whose
 * time is up do, one lost with its last Life does not. The one place that
 * decides it, for the Game's end, its analytics event and its result screen.
 */
export const countsAsWon = ({ status }: { readonly status: GameOverStatus }): boolean =>
  status !== 'lost';

/** Whether at least 60% of a Game's answers were right: «Влучно!» rather than «Не здавайся!» (spec #1880). */
export const onTarget = ({
  right,
  played,
}: {
  readonly right: number;
  readonly played: number;
}): boolean => played > 0 && right * 5 >= played * 3;

/**
 * Whether a Game over is a win for a Badge: one on target, as its poster says
 * (owner 10.12), that counts as won or is in a mode with no Round limit, which
 * only its last Life ends; a Game lost with its last Life before its Round
 * limit is none, whatever its answers (QA 10.12: «НЕ ЗДАВАЙСЯ!» stamped
 * «Перша перемога»). The XP table's share of right answers decides, besides,
 * whether the Game is recorded at all.
 */
export const winsBadge = (game: {
  readonly status: GameOverStatus;
  readonly roundLimit: number | undefined;
  readonly right: number;
  readonly played: number;
}): boolean => onTarget(game) && (countsAsWon(game) || game.roundLimit === undefined);

/**
 * How a Game ended (spec #1674): `finished` at its Round limit, `time-up` once
 * its time limit ran out, `lives-over` with its last Life lost. Each says the
 * Rounds played, the right answers, the XP the Game earned and whether it
 * beat the mode's Best result; a finished Game and a time-up also say whether
 * at least 60% of the answers were right, «Влучно!» rather than «Не здавайся!»
 * (spec #1880, as the board computes it).
 */
export type GameEnd = (
  | { readonly kind: 'finished' | 'time-up'; readonly onTarget: boolean }
  | { readonly kind: 'lives-over' }
) & {
  readonly played: number;
  readonly right: number;
  readonly xp: number;
  /** Whether the Game beat the mode's Best result before it; a mode's first Game beats none (owner, 08.12). */
  readonly newBest: boolean;
};

/** A Game over, with how it ended. */
export type GameOver = EndedGame & { readonly end: GameEnd };

/** The Game in play, or just over with how it ended. */
export type CurrentGame = PlayingGame | GameOver;

/**
 * A Game Mode on offer, with what its card needs from the Core: the mode's
 * id, the kind of Entry it asks about, its Best result, and whether a Game in
 * it can start now, or why not; or, just after the Game opens, that it is
 * still planned.
 */
export type GameModeOffer = {
  readonly modeId: string;
  readonly entryKind: EntryKind;
  /** The group of the mode screen its card stands in. */
  readonly group: GameHubGroup;
  /** The mode's Best result; left out before its first finished Game. */
  readonly best?: OfferedBest;
} & (
  | { readonly canStart: true }
  | { readonly canStart: false; readonly refusal: GameModeRefusal }
  | { readonly canStart: false; readonly planning: true }
);

/**
 * The Best result on a mode's offer: `of` is the mode's Round limit, when it
 * has one, so that the result counts Rounds of it («12 з 15»); without one
 * the result is a bare number («23»).
 */
export interface OfferedBest {
  readonly result: number;
  readonly of?: number;
}

/** The Game as it stands: the modes on offer, the Game in play and each mode's Best result. */
export interface GameState {
  /** The Game Modes the Edition turns on, in the order they register; none with the Game off. */
  readonly modes: readonly GameModeOffer[];
  /** The Game in play or just over; none on the mode screen. */
  readonly current: CurrentGame | undefined;
  /**
   * The Best result of each Game Mode on offer, by mode id, the Game just
   * over included: the best result of one finished Game in it (`resultOf`).
   * A mode has none before its first finished Game; none has with the Game off.
   */
  readonly bestResults: Readonly<Partial<Record<string, number>>>;
}

/** Whether the Game is still in play: a Round to answer, or one answered and waiting for «Далі». */
export const inPlay = <Game extends { readonly status: GameStatus }>(
  game: Game,
): game is Extract<Game, { readonly status: GameInPlayStatus }> =>
  game.status === 'playing' || game.status === 'answered';
