import type { Knowledge } from '../knowledge/knowledge';
import type { AnyEntryCard } from './entry-feed-card';
import type { FeedNoticeContent } from './feed-notices';
import type { LocalDate } from '../local-date';
import type { AskedQuickQuestion } from '../game/quick-question';
import type { OwnWord } from '../own-words/own-words';

export type {
  AnyEntryCard,
  EntryFeedCard,
  IdiomFeedCard,
  SynonymRowFeedCard,
  TipFeedCard,
  WordFeedCard,
} from './entry-feed-card';

/**
 * The card of a Feed Notice: a Feed card that is not an Entry. It counts in
 * no turn and no Review slot and makes nothing Seen; swiping past it closes
 * it for its local day.
 */
export type FeedNoticeCard = FeedNoticeContent & {
  readonly kind: 'notice';
  /** The local day the Feed Notice is of. */
  readonly day: LocalDate;
  readonly entryId?: undefined;
  /** A Feed Notice is never a Review. */
  readonly review?: undefined;
};

/**
 * The card of a Quick Question: one pick Round of an enabled Game Mode over
 * an Eligible Entry, in a Feed slot of its own. Like a Feed Notice it counts
 * in no turn and no Review slot and makes nothing Seen. It holds the
 * question as the reader sees it, the right option kept out until its
 * `answer`, judged by the Core, comes.
 */
type QuickQuestionCard = AskedQuickQuestion & {
  readonly kind: 'quick-question';
  readonly entryId?: undefined;
  readonly review?: undefined;
};

/**
 * The card of an Own Word, while the reader has them shown in the Feed. Like
 * a Quick Question it counts in no turn and no Review slot, and makes nothing
 * Seen.
 */
export interface OwnWordFeedCard {
  readonly kind: 'own-word';
  readonly word: OwnWord;
  readonly entryId?: undefined;
  readonly review?: undefined;
}

/**
 * One card of the Feed: an Entry, the end-of-Cycle card that tells the
 * reader every live Entry is Seen and the next card starts a new Cycle, or a
 * Feed Notice. The end-of-Cycle card, a Feed Notice, an Own Word and a Quick Question show
 * no Entry as theirs, so any card's `entryId` reads undefined there.
 */
export type FeedCard =
  | AnyEntryCard
  | { readonly kind: 'end-of-cycle'; readonly entryId?: undefined }
  | FeedNoticeCard
  | QuickQuestionCard
  | OwnWordFeedCard;

/**
 * The card as a Review, labelled «Повторення», while the Entry's card shows
 * one: wherever it is shown, the Feed and every Entry screen.
 */
export function asReviewIfDue<Card extends AnyEntryCard>(
  card: Card,
  knowledge: Pick<Knowledge, 'state'>,
): Card {
  return knowledge.state.shown.get(card.entryId) === 'review' ? { ...card, review: true } : card;
}
