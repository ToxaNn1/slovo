import { RARITIES, type EntryKind, type Rarity } from '@slovo/contracts';

import { ALL_KINDS } from '../entries/entry-kinds';
import type { EntryRowModel } from '../entries/entry-row';
import { dayNumber, parseLocalDate, type LocalDate } from '../local-date';
import { isDue, shownMark, type KnowledgeMark, type KnowledgeRecord } from './knowledge-record';

/** An Entry the reader is learning, in the «Вчу» list. */
export interface LearningEntry {
  readonly entryId: string;
  /** The local days from today to its next Review: 0 for today, negative for a day past; due at 0 or less. */
  readonly daysUntilReview: number;
  /** What its row in a list shows. */
  readonly row: EntryRowModel;
}

/**
 * The Entries marked Known, Learned or not, counted by their kind of Entry
 * (Idioms with place names), Synonym Rows and Tips too (spec #730 story 37).
 * An id the Language Pack doesn't have is counted as no kind.
 */
export type KnownCounts = Readonly<Record<EntryKind, number>>;

/**
 * The confirmed Entries: Known on a Review of 7 days or later, or
 * answered right in a Game or a Quick Question. Every confirmed Entry the
 * Language Pack has counts in the total; a Word counts by its rarity too.
 */
export interface ConfirmedCounts {
  readonly total: number;
  readonly byRarity: Readonly<Record<Rarity, number>>;
}

/** What an Entry's card shows about knowledge: its Knowledge Mark, or none while it is due, as a Review. */
export type ShownKnowledge = KnowledgeMark | 'review';

/**
 * The Knowledge Marks as they stand on today's local day. A Hidden Entry is
 * left out of `learning` and `due` until it is restored; the Mix and the
 * Rarity Range leave them as they are, and the Feed and the Game skip what
 * is not eligible themselves. All empty and 0 with the `knowledge` Feature
 * Switch off.
 */
export interface KnowledgeState {
  /**
   * The Entries the reader is learning: every Entry marked Unknown that is not
   * yet Learned, Known on a Review since or not, sorted by the next Review
   * day. An id the Language Pack doesn't have is left out.
   */
  readonly learning: readonly LearningEntry[];
  /** The Entries marked Known, by kind; the same object until a count changes. */
  readonly known: KnownCounts;
  /**
   * The confirmed Entries, which the Profile and the Badges count, a Hidden
   * Entry too; the same object until a count changes.
   */
  readonly confirmed: ConfirmedCounts;
  // With the `confirmedEntries` Feature Switch off the confirmed counts are 0 and nothing is confirmed.
  /**
   * The Entries due for Review today, in no set order, for the Feed to bring
   * back, the Game to ask and Progress to count. A Retired Entry is never
   * among them, as nothing brings it back (ADR 0214).
   */
  readonly due: readonly string[];
  /**
   * What the card of each marked Entry shows, on every surface (the Feed and
   * every Entry screen): its Knowledge Mark, or `review` while it is due, when
   * the card shows no mark and is labelled «Повторення». An Entry not in it
   * shows neither.
   */
  readonly shown: ReadonlyMap<string, ShownKnowledge>;
}

const noneKnown: KnownCounts = { word: 0, correction: 0, idiom: 0, synonymRow: 0, tip: 0 };
export const noneConfirmed: ConfirmedCounts = {
  total: 0,
  byRarity: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
};

/** The state with the `knowledge` Feature Switch off. */
export const knowledgeOff: KnowledgeState = {
  learning: [],
  known: noneKnown,
  confirmed: noneConfirmed,
  due: [],
  shown: new Map(),
};

const sameCounts = (one: KnownCounts, other: KnownCounts) =>
  ALL_KINDS.every((kind) => one[kind] === other[kind]);

const sameConfirmed = (one: ConfirmedCounts, other: ConfirmedCounts) =>
  one.total === other.total &&
  RARITIES.every((rarity) => one.byRarity[rarity] === other.byRarity[rarity]);

export const sameKnowledgeState = (one: KnowledgeState, other: KnowledgeState) =>
  one.known === other.known &&
  one.confirmed === other.confirmed &&
  one.due.length === other.due.length &&
  one.due.every((entryId, place) => other.due[place] === entryId) &&
  one.shown.size === other.shown.size &&
  [...one.shown].every(([entryId, shown]) => other.shown.get(entryId) === shown) &&
  one.learning.length === other.learning.length &&
  one.learning.every(
    (entry, place) =>
      other.learning[place]?.entryId === entry.entryId &&
      other.learning[place].daysUntilReview === entry.daysUntilReview,
  );

/**
 * Opens the Knowledge Marks over the user state, for the Core composition.
 * The state follows `dayStarted`, the new local day the day change turns to,
 * and a tapped mark is written through `countMark`, with the Community
 * Counters' changes that count it; the marks name what they need of the counters, as the

/** The kept Knowledge Marks and confirmed Entries the state is made of, with the rows the Language Pack has of them. */
export interface KnowledgeStateSource {
  readonly records: ReadonlyMap<string, KnowledgeRecord>;
  /** The confirmed Entries' ids, each with the instant it was confirmed. */
  readonly confirmed: ReadonlyMap<string, string>;
  readonly rowOf: ReadonlyMap<string, EntryRowModel>;
  /** The marked Entries that are Retired: none of them is ever due for Review (ADR 0214). */
  readonly retired: ReadonlySet<string>;
}

/** The confirmed-Entry counts, keeping the object `had` while they are the same. */
function confirmedOf(
  { confirmed, rowOf }: KnowledgeStateSource,
  had: ConfirmedCounts,
): ConfirmedCounts {
  let total = 0;
  const byRarity: Record<Rarity, number> = { ...noneConfirmed.byRarity };
  for (const entryId of confirmed.keys()) {
    const row = rowOf.get(entryId);
    if (row === undefined) continue;
    total += 1;
    if (row.kind === 'word') byRarity[row.rarity] += 1;
  }
  const counts = { total, byRarity };
  return sameConfirmed(counts, had) ? had : counts;
}

/**
 * The state of the records on the local day `today`, the `knowledge` Feature
 * Switch aside, keeping the `known` and `confirmed` counts it had while
 * they are the same.
 */
export function knowledgeStateOf(
  source: KnowledgeStateSource,
  hidden: (entryId: string) => boolean,
  today: LocalDate,
  had: Pick<KnowledgeState, 'known' | 'confirmed'> = knowledgeOff,
): KnowledgeState {
  const { records, rowOf, retired } = source;
  const reviews: { entryId: string; reviewDay: string }[] = [];
  const due: string[] = [];
  const shown = new Map<string, ShownKnowledge>();
  const counts = { ...noneKnown };
  for (const [entryId, record] of records) {
    const kind = rowOf.get(entryId)?.kind;
    if (record.mark === 'known' && kind !== undefined) counts[kind] += 1;
    // A Hidden Entry's card, opened where the reader keeps it, still shows its mark.
    shown.set(entryId, shownMark(record, today) ?? 'review');
    if (hidden(entryId)) continue;
    if (record.reviewDay !== null) reviews.push({ entryId, reviewDay: record.reviewDay });
    if (isDue(record, today) && !retired.has(entryId)) due.push(entryId);
  }
  const learning = reviews
    .sort((a, b) => a.reviewDay.localeCompare(b.reviewDay))
    .flatMap(({ entryId, reviewDay }) => {
      const row = rowOf.get(entryId);
      const daysUntilReview = dayNumber(parseLocalDate(reviewDay)) - dayNumber(today);
      return row === undefined ? [] : [{ entryId, daysUntilReview, row }];
    });
  const known = sameCounts(counts, had.known) ? had.known : counts;
  return { learning, known, confirmed: confirmedOf(source, had.confirmed), due, shown };
}
