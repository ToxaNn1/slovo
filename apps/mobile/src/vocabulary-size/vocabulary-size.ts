import { fill } from '@slovo/contracts';
import {
  vocabularySizeChangeText,
  vocabularySizeEstimateText,
  vocabularySizeTotalText,
  type Composition,
  type VocabularySizeKept,
  type VocabularySizeResult,
} from '@slovo/core';
import { rarityRangeLabel } from '@slovo/ui';

import { useCompositionRead } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';

const strings = editionStrings.vocabularySize;

/** What the Vocabulary Size Test's card on the Games hub draws. */
export interface VocabularySizeCardContent {
  readonly title: string;
  readonly line: string;
  readonly action: string;
  /** «Минулого разу — близько 7 000 слів», none before a first result. */
  readonly last: string | undefined;
}

const readLast = (composition: Composition) => composition.vocabularySize.last();
/** The test tells of each result kept, here or by Sync. */
const lastChanges = (composition: Composition) => ({
  subscribe: (listener: () => void) => composition.vocabularySize.watch(listener),
});

/**
 * The hub card of the Vocabulary Size Test while its switch is on in effect:
 * «Перевірити» before a first result, then the last number and «Перевірити ще
 * раз»; none while it is off or the last result is still being read.
 */
export function useVocabularySizeCard(): VocabularySizeCardContent | undefined {
  const on = useEditionInEffect().isFeatureEnabled('vocabularySize');
  const reading = useCompositionRead(
    readLast,
    'Could not read the last Vocabulary Size Test',
    lastChanges,
  );
  if (!on || reading.status === 'loading') return undefined;
  const last = reading.status === 'ready' ? reading.value : undefined;
  const { card } = strings;
  return {
    title: card.title,
    line: card.line,
    action: last === undefined ? card.start : card.again,
    last:
      last === undefined
        ? undefined
        : fill(card.last, { estimate: vocabularySizeEstimateText(last.estimate, editionStrings) }),
  };
}

/** The texts of a result, as its screen shows them. */
export interface VocabularySizeResultTexts {
  readonly estimate: string;
  readonly of: string;
  readonly share: number;
  readonly change: string | undefined;
  readonly rarity: string;
}

/** The result's texts: the estimate, what it is out of, the change from the last result and the Rarity Range set. */
export function vocabularySizeResultTexts(
  result: VocabularySizeResult,
  range: { readonly from: number; readonly to: number },
): VocabularySizeResultTexts {
  return {
    estimate: vocabularySizeEstimateText(result.estimate, editionStrings),
    of: vocabularySizeTotalText(result.total, editionStrings, edition.locale),
    share: result.total === 0 ? 0 : result.estimate / result.total,
    change: vocabularySizeChangeText(result, result.previous, editionStrings),
    rarity: fill(strings.result.rarity, {
      range: rarityRangeLabel(editionStrings.settings.rarity, range),
    }),
  };
}

/** The Share Card's subject of a result. */
export const vocabularySizeShareSubject = ({ estimate, total, date }: VocabularySizeKept) => ({
  vocabularySize: { estimate, total, date },
});
