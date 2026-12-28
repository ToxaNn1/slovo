import type { Composition } from '@slovo/core';
import { Button, ListPlaySheet, space, useUndoToast, type ListPlayChoice } from '@slovo/ui';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCompositionRead } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { eligibility, useStartFlashcards } from '@/game/flashcards';
import { FLASHCARDS_ROW } from '@/game/new-games';
import { useGameActions } from '@/game/game';
import { gameModeStrings } from '@/game/game-modes';
import { useOpenScreen } from '@/use-open-screen';

const { game: strings } = editionStrings;

/** What can start from the list: Flashcards first, then the Game Modes in their order on the hub. */
async function choicesOf(
  { game, flashcards }: Composition,
  entryIds: readonly string[],
): Promise<readonly ListPlayChoice[]> {
  const cards = await flashcards.canStart(entryIds);
  const modes = await game.listModes(entryIds);
  return [
    ...(cards
      ? [
          {
            key: FLASHCARDS_ROW,
            title: strings.flashcards.title,
            line: strings.flashcards.oneLiner,
          },
        ]
      : []),
    ...modes.map((modeId) => {
      const { title, oneLiner } = gameModeStrings(strings.modes, modeId);
      return { key: modeId, title, line: oneLiner };
    }),
  ];
}

/**
 * «Грати» over a Collection, Favorites or History, with the sheet of what can
 * start from it; nothing while nothing can. What the reader chooses starts
 * once the sheet has slid away, so its screen never opens under a modal; a
 * choice that can start no longer says why in a toast.
 */
export function ListPlay({ entryIds }: { entryIds: readonly string[] }) {
  // The ids as one text, so only another list is read again, not another array of it.
  const list = entryIds.join(' ');
  const read = useCallback(
    (composition: Composition) => choicesOf(composition, list === '' ? [] : list.split(' ')),
    [list],
  );
  const choices = useCompositionRead(
    read,
    'Could not read what can start from a list',
    eligibility,
  );
  const { startList } = useGameActions();
  const startFlashcards = useStartFlashcards();
  const openScreen = useOpenScreen();
  const showToast = useUndoToast();
  const [open, setOpen] = useState(false);
  const chosen = useRef<string | undefined>(undefined);
  const start = async (key: string) => {
    const cards = key === FLASHCARDS_ROW;
    const started = cards ? await startFlashcards(entryIds) : await startList(key, entryIds);
    if (started) openScreen(cards ? '/saved/flashcards' : '/saved/play');
    else showToast({ message: strings.flashcards.tooFew, brief: true });
  };
  if (choices.status !== 'ready' || choices.value.length === 0) return null;
  return (
    <View style={styles.play}>
      <Button
        testID="list-play-button"
        size="medium"
        label={strings.listPlay.button}
        accessibilityHint={strings.listPlay.hint}
        onPress={() => {
          chosen.current = undefined;
          setOpen(true);
        }}
      />
      <ListPlaySheet
        visible={open}
        choices={choices.value}
        onChoose={(key) => {
          chosen.current = key;
          setOpen(false);
        }}
        onCancel={() => {
          setOpen(false);
        }}
        onDismissed={() => {
          const key = chosen.current;
          chosen.current = undefined;
          if (key !== undefined) void start(key);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  play: { paddingHorizontal: space[6], paddingVertical: space[3] },
});
