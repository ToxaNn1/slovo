import type { CrossingCrossword, CrosswordSolve } from '@slovo/core';
import {
  BackHeader,
  CrosswordSolvedPoster,
  DailyCrosswordBoard,
  UndoToastProvider,
  useUndoToast,
  space,
  useTokens,
} from '@slovo/ui';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { logError } from '@/diagnostics/log';
import { editionStrings } from '@/edition/edition';
import { crosswordShare } from '@/game/crossword-share';
import { useCrossingCrossword, type CrossingCrosswordPlay } from '@/game/crossing-crossword';
import { useDailyCrossword } from '@/game/daily-crossword';
import { useScreenReader } from '@/game/screen-reader';
import { MascotAs } from '@/mascot-as';
import { useStoreReviewAt } from '@/progress/store-review';
import { useEditionInEffect } from '@/edition/remote-switches';

const { game: strings } = editionStrings;
const boardTexts = {
  next: strings.dailyCrossword.nextWord,
  wheelHint: strings.dailyCrossword.wheelHint,
  wheelHintShort: strings.dailyCrossword.wheelHintShort,
  miss: strings.dailyCrossword.miss,
  solved: strings.dailyCrossword.solved,
  check: strings.dailyCrossword.check,
  tileLabel: (letter: string) => letter,
};

/**
 * Today's Daily Crossword, opened from its card on the Game's mode screen:
 * the crossing one played on the Letter Wheel. The progress stays on the device,
 * so «Назад» and the card's «Продовжити» find it; a day solved on another
 * device opens solved. On a day no pattern fills, when it cannot open, or
 * with the crossword turned off while the reader is on it, the screen goes
 * back to the Game.
 */
export default function DailyCrosswordScreen() {
  const opening = useDailyCrossword();
  if (opening === undefined) return <CrosswordFrame />;
  if (opening.kind === 'open') return <CrossingCrosswordScreen opened={opening.crossword} />;
  return <BackToGame />;
}

/**
 * Goes back to the Game under the screen rather than putting a new one in its
 * place, so the Game tab's stack holds one Game and Back on it leaves the tab.
 */
function BackToGame() {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.dismissTo('/game');
    }, [router]),
  );
  return <CrosswordFrame />;
}

/**
 * The screen's background and its header with «Назад», over the content;
 * empty while the crossword opens.
 */
function CrosswordFrame({
  children,
  action,
}: {
  children?: ReactNode;
  action?: { label: string; onPress: () => void } | undefined;
}) {
  const router = useRouter();
  const { colors } = useTokens();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="daily-crossword-screen"
      style={[
        styles.screen,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.header}>
        <BackHeader
          title={strings.dailyCrossword.title}
          titleRole="crosswordHeader"
          back={{
            label: strings.title,
            testID: 'daily-crossword-screen-back',
            onPress: () => {
              router.back();
            },
          }}
          action={action}
        />
      </View>
      {children}
    </View>
  );
}

/**
 * The crossing Daily Crossword on its board; a trace that spells no Word is said
 * «Десь закралася помилка. Шукай уважніше!»; «Розвʼязано!» once every Word is solved.
 */
function CrossingCrosswordScreen({ opened }: { opened: CrossingCrossword }) {
  const crossword = useCrossingCrossword(opened);
  const accessibleMode = useScreenReader();
  const { solve, miss } = crossword;
  const solved = solve !== undefined;
  // A day solved before the screen opened is no moment of success.
  const [solvedOnOpen] = useState(solved);
  useStoreReviewAt('crosswordSolved', solved && !solvedOnOpen ? 'solved' : undefined);
  const texts = strings.dailyCrossword;
  const inEffect = useEditionInEffect();
  const solvedScreen = inEffect.isFeatureEnabled('crosswordSolvedScreen');
  // A day solved with a Hint says so (QA 10.12).
  const solvedText = solvedScreen
    ? solve?.hinted === true
      ? texts.solvedScreen.titleHinted
      : texts.solvedScreen.title
    : texts.solved;

  useEffect(() => {
    if (!solved) return;
    AccessibilityInfo.announceForAccessibility(solvedText);
  }, [solved, solvedText]);

  useEffect(() => {
    if (miss === undefined) return;
    AccessibilityInfo.announceForAccessibility(texts.miss);
  }, [miss, texts.miss]);

  if (solve !== undefined && solvedScreen) {
    return (
      <UndoToastProvider>
        <CrossingCrosswordSolved
          crossword={crossword}
          solve={solve}
          withTime={inEffect.isFeatureEnabled('crosswordSolveTime')}
        />
      </UndoToastProvider>
    );
  }

  return (
    <CrosswordFrame
      action={
        crossword.hint === undefined || solved
          ? undefined
          : { label: texts.hint, onPress: crossword.hint }
      }
    >
      <DailyCrosswordBoard
        testID="crossing-crossword"
        play={crossword}
        solved={solved}
        accessibleMode={accessibleMode}
        texts={boardTexts}
      />
    </CrosswordFrame>
  );
}

/**
 * The solved screen of the crossing Daily Crossword: «Розгадано!», or
 * «Розгадано з підказками» after a Hint, with the Solve time and the Mascot celebrating, the grid with no letter and
 * the share line. «Поділитися» opens the share sheet with the share line and
 * the grid in squares, then says «Скопійовано. Жодної літери — тільки клини.»;
 * «До ігор» goes to the Games hub.
 */
function CrossingCrosswordSolved({
  crossword,
  solve,
  withTime,
}: {
  crossword: CrossingCrosswordPlay;
  solve: CrosswordSolve;
  withTime: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useUndoToast();
  const texts = strings.dailyCrossword;
  const share = crosswordShare(crossword, solve, texts, withTime);
  return (
    <View
      testID="daily-crossword-screen"
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <CrosswordSolvedPoster
        time={share.time}
        hinted={solve.hinted}
        grid={share.grid}
        share={share}
        onShare={() => {
          Share.share({ message: share.message }).then(
            ({ action }) => {
              if (action === Share.sharedAction)
                toast({ message: texts.share.copied, brief: true });
            },
            (error: unknown) => {
              logError('Could not share the Daily Crossword', error);
            },
          );
        }}
        onToGames={() => {
          router.dismissTo('/game');
        }}
        mascot={<MascotAs state="celebrates" ground="accent" />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: space[4], paddingTop: space[2] },
});
