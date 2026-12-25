import { fill, type EditionStrings, type Plural } from '@slovo/contracts';
import { withoutStress, type Collection } from '@slovo/core';

/** Whether a Collection has something to share: with only Own Words in it, sharing is not offered at all. */
export type CollectionSharing = 'offered' | 'empty' | 'none';

export function sharingOf({ count, entryCount }: Collection): CollectionSharing {
  if (entryCount > 0) return 'offered';
  return count === 0 ? 'empty' : 'none';
}

/** A Collection's card on the Collections screen. */
export interface CollectionRowModel {
  readonly id: string;
  readonly name: string;
  /** How many Entries it holds, in the Edition's plural form. */
  readonly count: string;
  readonly sharing: CollectionSharing;
  /**
   * What VoiceOver reads for the card: the name, the count and the newest
   * Lemmas, without the Stress mark the voices break a word at.
   */
  readonly accessibilityLabel: string;
  /** What VoiceOver reads for the card's menu action. */
  readonly moreLabel: string;
}

/** The Collections screen's cards, in the order of the Collections (newest first). */
export function collectionRows({
  collections,
  strings,
  count,
}: {
  collections: readonly Collection[];
  strings: EditionStrings['collections'];
  count: (forms: Plural, count: number) => string;
}): readonly CollectionRowModel[] {
  const { screen } = strings;
  return collections.map((collection) => {
    const { id, name, count: total, newestLemmas } = collection;
    const entries = count(strings.count, total);
    return {
      id,
      name,
      count: entries,
      sharing: sharingOf(collection),
      accessibilityLabel:
        newestLemmas.length === 0
          ? fill(strings.collectionLabel, { name, count: entries })
          : fill(screen.rowLabel, {
              name,
              count: entries,
              lemmas: withoutStress(newestLemmas.join(', ')),
            }),
      moreLabel: fill(screen.moreLabel, { name }),
    };
  });
}
