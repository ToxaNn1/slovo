import type { FlashcardsDeck } from '@slovo/core';
import {
  FlashcardsEnd,
  FlashcardsGuide,
  FlashcardsPlay,
  UndoToastProvider,
  useTokens,
} from '@slovo/ui';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useComposition } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { useDealtCards, useFlashcardsDeck, useFlashcardsPlay } from '@/game/flashcards';
import { gameRulesSeen, seeGameRules } from '@/game/game-rules-seen';
import { FLASHCARDS_ROW } from '@/game/new-games';
import { usePlayScreen } from '@/game/play-screen';
import { MascotAs } from '@/mascot-as';
import { ReadFailed } from '@/read-failed';

const { game: strings } = editionStrings;

/**
 * Flashcards on their own screen, over the Games hub or the list they were
 * dealt from: the guide before the first deal on the device, the cards, then
 * their end, whose way out names where it goes back to. The edge swipe back is
 * off, as «Знаю» is a swipe right.
 */
export function FlashcardsScreen({ from }: { from: 'hub' | 'list' }) {
  const { colors } = useTokens();
  const { flashcards } = useComposition();
  const deck = useFlashcardsDeck();
  const [guided, setGuided] = useState(() => gameRulesSeen(FLASHCARDS_ROW));
  const leave = useCallback(() => {
    flashcards.leave();
  }, [flashcards]);
  usePlayScreen({
    on: deck !== undefined,
    leave,
    home: from === 'hub' ? '/game' : '/saved',
  });
  return (
    <>
      <SafeAreaView
        testID="flashcards-screen"
        edges={['top']}
        style={[styles.screen, { backgroundColor: colors.background }]}
      >
        <Stack.Screen options={{ gestureEnabled: false }} />
        <UndoToastProvider>
          {deck !== undefined && <Deal dealt={deck} from={from} guided={guided} />}
        </UndoToastProvider>
      </SafeAreaView>
      {/* Outside the safe area, as its scrim covers the status bar too. */}
      {deck !== undefined && !guided && (
        <FlashcardsGuide
          onDone={() => {
            seeGameRules(FLASHCARDS_ROW);
            setGuided(true);
          }}
        />
      )}
    </>
  );
}

function Deal({
  dealt,
  from,
  guided,
}: {
  dealt: FlashcardsDeck;
  from: 'hub' | 'list';
  /** Whether the guide is over: under it the cards are read, and nothing is drawn. */
  guided: boolean;
}) {
  const router = useRouter();
  const { flashcards } = useComposition();
  const cards = useDealtCards(dealt.cards);
  const { deck, turn, flip, answer } = useFlashcardsPlay(dealt);
  const leave = () => {
    router.back();
  };
  if (!guided) return null;
  if (deck.status === 'over') {
    return (
      <FlashcardsEnd
        known={deck.known.length}
        unknown={deck.unknown}
        away={{
          label: from === 'hub' ? strings.finals.toGames : strings.flashcards.end.toList,
          onPress: leave,
        }}
        onAgain={() => {
          flashcards.again();
        }}
        mascot={
          <MascotAs state={deck.unknown.length === 0 ? 'celebrates' : 'happy'} ground="accent" />
        }
      />
    );
  }
  if (cards.status === 'failed') {
    return (
      <ReadFailed
        back={{ testID: 'flashcards-back-link', label: editionStrings.back }}
        onRetry={cards.retry}
        testID="flashcards-failed"
      />
    );
  }
  const word = deck.cards[deck.at];
  const card =
    cards.status === 'ready' && word !== undefined ? cards.value.get(word.id) : undefined;
  if (card === undefined) return null;
  return (
    <FlashcardsPlay
      card={card}
      turn={turn}
      at={deck.at}
      total={deck.cards.length}
      flipped={deck.flipped}
      onFlip={flip}
      onAnswer={answer}
      onExit={leave}
    />
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
