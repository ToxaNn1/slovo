import type { CurrentGame, GameEnd } from './game-state';

/**
 * The outcome of a judged answer, stated by the Core once per answer: right,
 * or wrong and whether it cost a Life, and whether its Interface sound plays.
 * The shell's one adapter turns it into sound and haptics; the views only draw.
 */
export type AnswerOutcome = {
  /**
   * The judged answer the outcome is of. A judged answer has one outcome, so
   * an answer kept and seen again is the outcome already played, not a new one.
   */
  readonly of: object;
  /** Whether its Interface sound plays: only an answer in a Game has one. */
  readonly sound: boolean;
} & (
  | { readonly kind: 'right' }
  /** A wrong answer costs a Life only in a Game with Lives. */
  | { readonly kind: 'wrong'; readonly lifeLost: boolean }
);

/** A Game won on target, the one end of a Game the shell plays. */
export interface WinOutcome {
  readonly kind: 'won';
  /** The end the outcome is of. */
  readonly of: GameEnd;
}

/** What the shell plays: the outcome of a judged answer, or of a Game's end. */
export type GameOutcome = AnswerOutcome | WinOutcome;

/**
 * The outcome of the answer the Game judged last: the Round's, or, once the
 * Game has moved on, the one of the Round before. None before the first
 * answer. It costs a Life only in a Game with Lives, and its sound plays.
 */
export function answerOutcome(
  game: Pick<CurrentGame, 'round' | 'played' | 'lives'>,
): AnswerOutcome | undefined {
  const judged = game.round.answer ?? game.played.at(-1)?.answer;
  if (judged === undefined) return undefined;
  return judged.right
    ? { kind: 'right', of: judged, sound: true }
    : { kind: 'wrong', of: judged, sound: true, lifeLost: game.lives !== undefined };
}

/**
 * The outcome of an answer judged outside a Game, a Quick Question's or a
 * Due Quiz's: it has no Life to cost and no Interface sound.
 */
export function askedOutcome(judged: { readonly right: boolean }): AnswerOutcome {
  return judged.right
    ? { kind: 'right', of: judged, sound: false }
    : { kind: 'wrong', of: judged, sound: false, lifeLost: false };
}

/**
 * The outcome of a Game's end: a win when it ended on target, at its Round
 * limit or with its time up. A Game lost with its last Life, or ended short
 * of the target, has none.
 */
export function gameEndOutcome(end: GameEnd): WinOutcome | undefined {
  return end.kind !== 'lives-over' && end.onTarget ? { kind: 'won', of: end } : undefined;
}
