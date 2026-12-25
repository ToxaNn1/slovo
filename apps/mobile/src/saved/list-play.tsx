import type { Composition } from '@slovo/core';
import { Button, ListPlaySheet, space, type ListPlayChoice } from '@slovo/ui';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCompositionRead } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { FLASHCARDS_ROW, useStartFlashcards } from '@/game/flashcards';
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
 * once the sheet has slid away, so its screen never opens under a modal.
 */
export function ListPlay({ entryIds }: { entryIds: readonly string[] }) {
  // The ids as one text, so only another list is read again, not another array of it.
  const list = entryIds.join(' ');
  const read = useCallback(
    (composition: Composition) => choicesOf(composition, list === '' ? [] : list.split(' ')),
    [list],
  );
  const choices = useCompositionRead(read, 'Could not read what can start from a list');
  const { startList } = useGameActions();
  const startFlashcards = useStartFlashcards();
  const openScreen = useOpenScreen();
  const [open, setOpen] = useState(false);
  const chosen = useRef<string | undefined>(undefined);
  const start = async (key: string) => {
    if (key === FLASHCARDS_ROW) {
      if (await startFlashcards(entryIds)) openScreen('/saved/flashcards');
    } else if (await startList(key, entryIds)) openScreen('/saved/play');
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
