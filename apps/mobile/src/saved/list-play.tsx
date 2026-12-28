import type { Composition } from '@slovo/core';
import {
  Button,
  ListPlaySheet,
  space,
  useUndoToast,
  type ListPlayChoice,
  type ListPlaySign,
} from '@slovo/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useComposition, useCompositionRead } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { eligibility, useStartFlashcards } from '@/game/flashcards';
import { FLASHCARDS_ROW } from '@/game/new-games';
import { useGameActions } from '@/game/game';
import { gameModeStrings } from '@/game/game-modes';
import { useSubscribed } from '@/opening';
import { useOpenScreen } from '@/use-open-screen';

const { game: strings } = editionStrings;

/** What can start from a list the reader keeps, as the Core tells it at once. */
interface ListStart {
  readonly cards: boolean;
  /** Whether anything can; undefined while the Language Pack still reads what it hangs on. */
  readonly any: boolean | undefined;
}

function startOf({ game, flashcards }: Composition, entryIds: readonly string[]): ListStart {
  const cards = flashcards.canStartOf(entryIds);
  return { cards, any: cards || game.canStartList(entryIds) };
}

/** What can start from the list, worked out at once and again as eligibility changes. */
function listStart(composition: Composition, entryIds: readonly string[]) {
  let start = startOf(composition, entryIds);
  return {
    get start() {
      return start;
    },
    subscribe(listener: () => void) {
      const tellAgain = () => {
        const now = startOf(composition, entryIds);
        if (now.cards === start.cards && now.any === start.any) return;
        start = now;
        listener();
      };
      const stop = eligibility(composition).subscribe(tellAgain);
      // A change made between the render and now, or while the screen did not listen.
      tellAgain();
      return stop;
    },
  };
}

/** What can start from the list, told at the first render and kept up to date. */
function useListStart(entryIds: readonly string[]): ListStart {
  const composition = useComposition();
  const source = useMemo(() => listStart(composition, entryIds), [composition, entryIds]);
  return useSubscribed(source, ({ start }) => start);
}

/** The Game Modes the list can start, with the list they were read for. */
function useListModes(entryIds: readonly string[]): readonly string[] | undefined {
  const read = useCallback(
    async ({ game }: Composition) => ({ of: entryIds, modes: await game.listModes(entryIds) }),
    [entryIds],
  );
  const state = useCompositionRead(read, 'Could not read what can start from a list', eligibility);
  // The modes that could not be read leave the sheet to Flashcards.
  if (state.status === 'failed') return [];
  // The last read stays until the next ends: never one of the former list.
  return state.status === 'ready' && state.value.of === entryIds ? state.value.modes : undefined;
}

/** The signs of the sheet that are drawn; any other mode's is its letters from the Edition. */
const DRAWN_SIGNS: Readonly<Record<string, ListPlaySign>> = {
  synonyms: { drawing: 'bars' },
  'idiom-meaning': { drawing: 'quotes' },
};

/** The rows of the sheet: Flashcards first, then the Game Modes in their order on the hub. */
function choicesOf(cards: boolean, modes: readonly string[]): readonly ListPlayChoice[] {
  return [
    ...(cards
      ? [
          {
            key: FLASHCARDS_ROW,
            title: strings.flashcards.title,
            line: strings.flashcards.oneLiner,
            sign: { drawing: 'cards' } as const,
          },
        ]
      : []),
    ...modes.map((modeId) => {
      const { title, oneLiner, glyph, listSign } = gameModeStrings(strings.modes, modeId);
      const sign = DRAWN_SIGNS[modeId] ?? { letters: listSign ?? glyph };
      return { key: modeId, title, line: oneLiner, sign };
    }),
  ];
}

/**
 * «Грати» over a Collection, Favorites or History, with the sheet of what can
 * start from it; nothing while nothing can. Whether anything can is known at
 * the first frame, so the list under it never moves; which Game Modes can is
 * read behind it, and a tap before that opens the sheet once it is. What the
 * reader chooses starts once the sheet has slid away, so its screen never
 * opens under a modal; a choice that can start no longer says why in a toast.
 */
export function ListPlay({ entryIds: given }: { entryIds: readonly string[] }) {
  // The ids as one text, so only another list is read again, not another array of it.
  const list = given.join(' ');
  const entryIds = useMemo(() => (list === '' ? [] : list.split(' ')), [list]);
  const { cards, any } = useListStart(entryIds);
  const modes = useListModes(entryIds);
  const choices = modes && choicesOf(cards, modes);
  const { startList } = useGameActions();
  const startFlashcards = useStartFlashcards();
  const openScreen = useOpenScreen();
  const showToast = useUndoToast();
  const [open, setOpen] = useState(false);
  /** How many taps waited for choices that turned out to be none. */
  const [waitsInVain, setWaitsInVain] = useState(0);
  const chosen = useRef<string | undefined>(undefined);
  const start = async (key: string) => {
    const cards = key === FLASHCARDS_ROW;
    const started = cards ? await startFlashcards(entryIds) : await startList(key, entryIds);
    if (started) openScreen(cards ? '/saved/flashcards' : '/saved/play');
    else showToast({ message: strings.flashcards.tooFew, brief: true });
  };
  const nothing = choices?.length === 0;
  // Nothing to choose after all, as when the read failed: the tap waits no longer, and is told why.
  if (open && nothing) {
    setOpen(false);
    setWaitsInVain(waitsInVain + 1);
  }
  useEffect(() => {
    if (waitsInVain > 0) showToast({ message: strings.flashcards.tooFew, brief: true });
  }, [waitsInVain, showToast]);
  if (!(any ?? (choices !== undefined && !nothing))) return null;
  return (
    <View style={styles.play}>
      <Button
        testID="list-play-button"
        size="medium"
        label={strings.listPlay.button}
        accessibilityHint={strings.listPlay.hint}
        onPress={() => {
          chosen.current = undefined;
          if (nothing) showToast({ message: strings.flashcards.tooFew, brief: true });
          else setOpen(true);
        }}
      />
      <ListPlaySheet
        visible={open && choices !== undefined}
        choices={choices ?? []}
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
