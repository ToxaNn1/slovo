import type { createInTurn } from '../in-turn';
import type { FeedSession } from './feed-session';

/** Makes a change of the Feed after the ones asked before it, so two changes never overlap. */
export type InTurn = ReturnType<typeof createInTurn>;

/**
 * What the parts of the Feed share: the cards of the session with the
 * reader's place among them, and the call that tells the Feed's subscribers
 * after a part changed them.
 */
export interface FeedCards {
  readonly session: FeedSession;
  readonly tell: () => void;
}
