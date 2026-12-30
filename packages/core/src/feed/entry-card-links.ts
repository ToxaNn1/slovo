import type { Entries } from '../entries/entries';
import { linkedSynonyms, type WordCardModel } from '../entries/word-card';
import type { Knowledge } from '../knowledge/knowledge';
import { buildEntryCard } from './build-entry-card';
import type { Cycle } from './cycle';
import { asReviewIfDue, type FeedCard } from './feed-card';
import type { FeedCards } from './feed-parts';

/**
 * The links of the Word cards to Corrections and Synonym Rows: they follow
 * the Hidden Entries and the Mix as the Cycle does, so a Hidden Entry is
 * never reached through a link.
 */
export interface EntryCardLinks {
  /**
   * Builds the Word cards of the session again once eligibility changed: a
   * Word card links no Correction that is Hidden, of a Category out of the
   * Mix or of the kind out of the Mix, and no Synonym Row that is Hidden or
   * out of the Mix. Each card keeps its place, and so does the reader; only
   * a card whose links changed is replaced, and nobody is told when none did.
   *
   * Only the Words the change touches are read again: a card that links an
   * Entry the Cycle no longer covers, and the Words that link an Entry the
   * Cycle covers again, which the Entries name.
   */
  refresh(): Promise<void>;
  /**
   * Links the Synonyms of the session's Word cards to their Words, for the
   * cards the Feed opened on, which are built without: only a card with a
   * Synonym SLOVO has is replaced, in its place, and nobody is told when none has.
   */
  linkSynonyms(): Promise<void>;
  /** `Feed.openLinkedCorrection`, out of turn. */
  openLinkedCorrection(position: number, correctionId: string): Promise<number | undefined>;
}

export function createEntryCardLinks({
  entries,
  cycle,
  knowledge,
  cards: { session, tell },
}: {
  entries: Entries;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state'>;
  cards: FeedCards;
}): EntryCardLinks {
  /** The Corrections and the Synonym Rows the Cycle covers: those a Word card may link. */
  function linkable(): ReadonlySet<string> {
    const { corrections, synonymRows } = cycle.order();
    return new Set([...corrections, ...synonymRows]);
  }
  /** What the Cycle covered of them when the links were last followed. */
  let linkableBefore = linkable();

  /** Puts the card `freshOf` gives in place of each card it gives one for, and tells when there is one. */
  async function rebuild(freshOf: (card: FeedCard) => Promise<FeedCard | undefined>) {
    const pairs = await Promise.all(
      session.all.map(async (card) => [card, await freshOf(card)] as const),
    );
    const rebuilt = new Map(pairs);
    if (pairs.every(([, fresh]) => fresh === undefined)) return;
    session.renew((card) => rebuilt.get(card) ?? card);
    tell();
  }

  return {
    async refresh() {
      const now = linkable();
      const back = [...now].filter((id) => !linkableBefore.has(id));
      linkableBefore = now;
      const linking = await entries.wordsLinking(back);
      await rebuild(async (card) => {
        if (card.kind !== 'word') return undefined;
        if (!linking.has(card.entryId) && linkedIds(card.model).every((id) => now.has(id)))
          return undefined;
        const entry = await entries.get(card.entryId);
        if (entry?.kind !== 'word') return undefined;
        const fresh = await buildEntryCard(entries, entry, card.wordOfTheDay);
        return sameLinks(card.model, fresh.model) ? undefined : fresh;
      });
    },

    linkSynonyms: () =>
      rebuild(async (card) => {
        if (card.kind !== 'word') return undefined;
        const texts = card.model.synonyms.map(({ text }) => text);
        const synonyms = await linkedSynonyms(card.entryId, texts, entries);
        return synonyms.some(({ wordId }) => wordId !== undefined)
          ? { ...card, model: { ...card.model, synonyms } }
          : undefined;
      }),

    async openLinkedCorrection(position, correctionId) {
      const card = session.cards[position];
      const linked = card?.kind === 'word' ? card.model.linkedCorrections : [];
      if (card === undefined || !linked.some((link) => link.correctionId === correctionId))
        return undefined;
      // A link the card still shows opens no Entry the Cycle doesn't cover: a
      // Hidden Entry never enters the Feed, not even through a link.
      if (!cycle.covers(correctionId)) return undefined;
      // Tapped again: the Correction's card is already there.
      if (session.cards[position + 1]?.entryId === correctionId) return position + 1;
      const correction = await entries.get(correctionId);
      if (correction?.kind !== 'correction') return undefined;
      session.insertAfter(
        card,
        asReviewIfDue(await buildEntryCard(entries, correction), knowledge),
      );
      tell();
      return position + 1;
    },
  };
}

/** The ids of the Corrections and the Synonym Row a Word card links. */
function linkedIds({ linkedCorrections, synonymRow }: WordCardModel): readonly string[] {
  const corrections = linkedCorrections.map(({ correctionId }) => correctionId);
  return synonymRow === undefined ? corrections : [...corrections, synonymRow.synonymRowId];
}

/** Whether two Word cards link the same Corrections and the same Synonym Row. */
function sameLinks(a: WordCardModel, b: WordCardModel): boolean {
  const links = ({ linkedCorrections, synonymRow }: WordCardModel) =>
    JSON.stringify([linkedCorrections, synonymRow]);
  return links(a) === links(b);
}
