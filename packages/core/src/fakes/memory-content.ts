import type {
  CuratedCollection,
  Category,
  Correction,
  Entry,
  EntryKind,
  Idiom,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';

import type { ContentReadPort } from '../ports';

/**
 * A content read port over Entries held in memory, for tests. It lists them
 * in the order given, and holds to the same contract as the pack reader.
 * Without `categories` it lists the Categories of the Words, in the order
 * they first appear, each named and described by its id and loud, so every
 * Word has its Category as in a pack. Without `correctionCategories` it lists those of the
 * Corrections the same way.
 */
export function createMemoryContentPort({
  categories,
  correctionCategories,
  words = [],
  corrections = [],
  idioms = [],
  synonymRows = [],
  tips = [],
  curatedCollections = [],
}: {
  categories?: readonly Category[];
  correctionCategories?: readonly Category[];
  words?: readonly Word[];
  corrections?: readonly Correction[];
  idioms?: readonly Idiom[];
  synonymRows?: readonly SynonymRow[];
  tips?: readonly Tip[];
  curatedCollections?: readonly CuratedCollection[];
} = {}): ContentReadPort {
  const liveWords = words.filter((word) => !word.retired);
  const ofKind: Readonly<Record<EntryKind, readonly Entry[]>> = {
    word: words,
    correction: corrections,
    idiom: idioms,
    synonymRow: synonymRows,
    tip: tips,
  };
  const entries = [...words, ...corrections, ...idioms, ...synonymRows, ...tips];
  const categoriesOf = (entries: readonly (Word | Correction)[]) =>
    [...new Set(entries.map((entry) => entry.categoryId))].map((id): Category => ({
      id,
      displayName: id,
      description: id,
      tone: 'loud',
    }));
  const packCategories = categories ?? categoriesOf(words);
  const packCorrectionCategories = correctionCategories ?? categoriesOf(corrections);
  return {
    listCategories: () => Promise.resolve(packCategories),
    listCorrectionCategories: () => Promise.resolve(packCorrectionCategories),
    listSubcategoriesWithWords: () =>
      Promise.resolve(
        liveWords.flatMap(({ categoryId, subcategoryId }, at) =>
          subcategoryId !== undefined &&
          liveWords.findIndex(
            (word) => word.categoryId === categoryId && word.subcategoryId === subcategoryId,
          ) === at
            ? [{ categoryId, subcategoryId }]
            : [],
        ),
      ),
    listIds: (kind: EntryKind, categoryId?: string) =>
      Promise.resolve(
        ofKind[kind]
          .filter(
            (entry) =>
              !entry.retired &&
              (categoryId === undefined ||
                ('categoryId' in entry && entry.categoryId === categoryId)),
          )
          .map((entry) => entry.id),
      ),
    listWords: () => Promise.resolve(liveWords),
    listLemmas: () => Promise.resolve(liveWords.map(({ id, lemma }) => ({ id, lemma }))),
    getEntries: (ids) => Promise.resolve(entries.filter((entry) => ids.includes(entry.id))),
    listLinkedWordIds: (correctionId) =>
      Promise.resolve(
        liveWords
          .filter((word) => word.correctionIds.includes(correctionId))
          .map((word) => word.id),
      ),
    listCuratedCollections: () => Promise.resolve(curatedCollections),
    listReplacedWords: () =>
      Promise.resolve(
        words.flatMap(({ id, retired, replacedBy }) =>
          retired && replacedBy !== undefined && words.some((word) => word.id === replacedBy)
            ? [{ id, replacedBy }]
            : [],
        ),
      ),
    listLinkingSynonymRowIds: (wordId) =>
      Promise.resolve(
        liveWords.some((word) => word.id === wordId)
          ? synonymRows
              .filter(
                (row) => !row.retired && row.members.some((member) => member.wordId === wordId),
              )
              .map((row) => row.id)
          : [],
      ),
  };
}
