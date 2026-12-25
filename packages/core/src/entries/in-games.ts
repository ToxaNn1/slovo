import type { AskableEntry, EligibleOfKind } from './entries';

/** An Entry a game or quiz may read: a Word or an Idiom may be kept out of them. */
interface Playable {
  readonly id: string;
  readonly outOfGame?: boolean;
}

/**
 * Whether the games and quizzes may use the Entry, as the Entry asked or as a
 * wrong option: never a Word or an Idiom the editor keeps out of them, for
 * one no Distractor pool fits (ADR 0232). The Feed, the widget, the cards and
 * the lists show such an Entry as any other.
 */
export const inGames = (entry: Playable): boolean => entry.outOfGame !== true;

/** The Entries the games and quizzes may use, in their order. */
export const ofGames = <E extends Playable>(entries: readonly E[]): readonly E[] =>
  entries.filter(inGames);

/** The eligible Entries of a kind the games may use, the live ones as they are; a refusal stays as it is. */
export function eligibleInGames<E extends AskableEntry>(
  eligible: EligibleOfKind<E>,
): EligibleOfKind<E> {
  return 'refusal' in eligible ? eligible : { ...eligible, entries: ofGames(eligible.entries) };
}
