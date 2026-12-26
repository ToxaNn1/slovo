import type { OwnWord, OwnWordDraft } from '@slovo/core';
import { OwnWordSheet, type EditionWord } from '@slovo/ui';
import { useCallback, useRef, useState, type ReactElement } from 'react';

import { useOpenEntry } from '@/entry-ahead';
import { useOwnWordKeeping } from '@/saved/own-words';

/** What the form is open for: a new word, with what is filled in already, or the change of one. */
interface Writing {
  readonly ownWordId?: string;
  readonly initial?: OwnWordDraft;
}

/**
 * The form of an Own Word for the screen that opens it: `add` opens it empty,
 * or with the text Search found nothing for, `edit` with the word as it is. A
 * Word the Edition already has opens at `hrefOf` once the sheet has slid away.
 * The screen draws `sheet`.
 */
export function useOwnWordForm(hrefOf: (entryId: string) => string): {
  add: (text?: string) => void;
  edit: (word: OwnWord) => void;
  sheet: ReactElement;
} {
  const { findWord, save } = useOwnWordKeeping();
  const openEntry = useOpenEntry();
  const [visible, setVisible] = useState(false);
  const [writing, setWriting] = useState<Writing>({});
  const toOpen = useRef<EditionWord>(undefined);
  const start = useCallback((what: Writing) => {
    toOpen.current = undefined;
    setWriting(what);
    setVisible(true);
  }, []);
  const add = useCallback(
    (text?: string) => {
      start(text === undefined ? {} : { initial: { text, meaning: '', partOfSpeech: 'noun' } });
    },
    [start],
  );
  const edit = useCallback(
    ({ ownWordId, text, meaning, partOfSpeech }: OwnWord) => {
      start({ ownWordId, initial: { text, meaning, partOfSpeech } });
    },
    [start],
  );
  return {
    add,
    edit,
    sheet: (
      <OwnWordSheet
        visible={visible}
        initial={writing.initial}
        findWord={findWord}
        onOpenWord={(word) => {
          toOpen.current = word;
          setVisible(false);
        }}
        onSave={async (draft) => {
          const refusal = await save(draft, writing.ownWordId);
          if (refusal === undefined) setVisible(false);
          return refusal;
        }}
        onClose={() => {
          setVisible(false);
        }}
        onDismissed={() => {
          const word = toOpen.current;
          toOpen.current = undefined;
          if (word !== undefined) openEntry(word.entryId, hrefOf(word.entryId));
        }}
      />
    ),
  };
}
