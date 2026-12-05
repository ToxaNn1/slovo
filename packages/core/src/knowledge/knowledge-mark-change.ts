import type { LocalDate } from '../local-date';
import { confirmsOnKnown, isDue, type KnowledgeRecord } from './knowledge-record';

/** What a change of an Entry's Knowledge Mark does. */
export type KnowledgeMarkChange =
  /** Nothing: the record stays as it is. */
  | { readonly kind: 'same' }
  /** The record is deleted. */
  | { readonly kind: 'clear' }
  | {
      readonly kind: 'mark';
      /** The next record, with the instant its mark was set. */
      readonly record: KnowledgeRecord;
      /** Whether the change answers a Review, which earns its XP. */
      readonly review: boolean;
      /** Whether the change confirms the Entry. */
      readonly confirms: boolean;
    };

/**
 * The change from the record `previous` to the record `next`. The record
 * keeps the instant its mark was set: a change that leaves the same mark, as
 * a Review answer «Знаю» on a Known Entry, keeps the time it had (or none,
 * for a mark set before 0.8.13). Only the reader's own mark (`counts`)
 * answers a Review, and earns XP once per Entry on a local day; a Game answer
 * earns the Game's XP. Known on a Review of 7 days or later confirms the
 * Entry when `canConfirm`. Each reading is asked only when the rule needs it.
 */
export function knowledgeMarkChange(
  previous: KnowledgeRecord | undefined,
  next: KnowledgeRecord | undefined | 'same',
  {
    counts,
    now,
    today,
    firstReviewToday,
    canConfirm,
  }: {
    counts: boolean;
    /** The instant now, as an ISO string. */
    now: () => string;
    today: () => LocalDate;
    firstReviewToday: () => boolean;
    /** Whether the `confirmedEntries` switch is on and the Entry is not confirmed yet. */
    canConfirm: () => boolean;
  },
): KnowledgeMarkChange {
  if (next === 'same' || (next === undefined && previous === undefined)) return { kind: 'same' };
  if (next === undefined) return { kind: 'clear' };
  const { mark } = next;
  const markedAt = mark === previous?.mark ? previous.markedAt : now();
  const review = counts && previous !== undefined && isDue(previous, today()) && firstReviewToday();
  const confirms = mark === 'known' && confirmsOnKnown(previous) && canConfirm();
  return {
    kind: 'mark',
    record: markedAt === undefined ? next : { ...next, markedAt },
    review,
    confirms,
  };
}
