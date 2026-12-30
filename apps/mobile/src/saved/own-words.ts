import type {
  DeletedOwnWord,
  KnowledgeMark,
  OwnWord,
  OwnWordDraft,
  OwnWordPlace,
  OwnWordPlaces,
} from '@slovo/core';
import type { EditionWord, OwnWordSaveRefusal } from '@slovo/ui';
import { createContext, useCallback, useMemo, useState } from 'react';

import { useComposition } from '../composition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useShell } from '../shell-value';

/** The reader's Own Words, newest first, kept up to date. */
export function useOwnWordList(): readonly OwnWord[] {
  return useSubscribed(useComposition().ownWords, ({ list }) => list);
}

/**
 * Shows the tab «Мої слова» of the Saved screen around it, for a list that is
 * one of its tabs. None on a list's own screen, which opens the route instead.
 */
export const ShowOwnWordsTab = createContext<(() => void) | undefined>(undefined);

/** How many Own Words the reader has, kept up to date: redraws only when the count changes. */
export function useOwnWordCount(): number {
  return useSubscribed(useComposition().ownWords, ({ list }) => list.length);
}

/** Where the reader has Own Words shown, kept up to date, and the switch of each place. */
export function useOwnWordPlaces(): {
  places: OwnWordPlaces;
  setPlace: (place: OwnWordPlace, shown: boolean) => void;
} {
  const { ownWords } = useComposition();
  return {
    places: useSubscribed(ownWords, ({ places }) => places),
    setPlace: (place, shown) => {
      void keep('Own Words', ownWords.setPlace(place, shown));
    },
  };
}

/** What the form of an Own Word asks of the Core. */
export function useOwnWordKeeping(): {
  /** The Word the Edition already has of the text, if any. */
  findWord: (text: string) => Promise<EditionWord | undefined>;
  /**
   * Keeps a new word, or the change of `ownWordId`; resolves to why it is
   * refused, if it is, the Edition's Word of its text among the reasons.
   */
  save: (draft: OwnWordDraft, ownWordId?: string) => Promise<OwnWordSaveRefusal | undefined>;
} {
  const { ownWords, search } = useComposition();
  return useMemo(
    () => ({
      async findWord(text) {
        const word = await search.wordOf(text);
        return word === undefined ? undefined : { entryId: word.id, lemma: word.lemma };
      },
      async save(draft, ownWordId) {
        const result = await (ownWordId === undefined
          ? ownWords.add(draft)
          : ownWords.edit(ownWordId, draft));
        // A word deleted meanwhile on another device has nothing left to refuse.
        if (result === undefined || result.ok) return undefined;
        return result.reason === 'in-edition' ? { inEdition: result.word } : result.reason;
      },
    }),
    [ownWords, search],
  );
}

/** What an Own Word's screen shows: the word, the one just deleted here with its undo, or that it is gone. */
export type OwnWordScreenModel =
  | {
      readonly state: 'word';
      readonly word: OwnWord;
      readonly mark: (mark: KnowledgeMark) => void;
      readonly remove: () => void;
    }
  | { readonly state: 'deleted'; readonly undo: () => void }
  | { readonly state: 'gone' };

/** One Own Word for its screen, kept up to date. */
export function useOwnWordScreen(ownWordId: string): OwnWordScreenModel {
  const { ownWords } = useComposition();
  const word = useSubscribed(ownWords, (open) => open.get(ownWordId));
  const compositionOpening = useShell().composition;
  // The delete from its start: the word leaves the list before the delete resolves.
  const [deleted, setDeleted] = useState<Promise<DeletedOwnWord | undefined>>();
  const undo = useCallback(() => {
    if (deleted === undefined) return;
    // The latest composition, which a reopen since the delete may have replaced.
    void keep(
      'Own Words',
      Promise.all([compositionOpening.latest(), deleted]).then(([open, word]) =>
        word === undefined ? undefined : open.ownWords.restore(word),
      ),
    );
  }, [compositionOpening, deleted]);
  if (word !== undefined) {
    return {
      state: 'word',
      word,
      mark: (mark) => {
        void keep('Own Words', ownWords.mark(ownWordId, mark));
      },
      remove: () => {
        const deletion = keep('Own Words', ownWords.delete(ownWordId));
        setDeleted(deletion);
        // Nothing was deleted here: the write failed, or the word went on another device.
        void deletion.then((word) => {
          if (word === undefined) setDeleted(undefined);
        });
      },
    };
  }
  return deleted === undefined ? { state: 'gone' } : { state: 'deleted', undo };
}
