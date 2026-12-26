import {
  BackLink,
  RarityTestQuestions,
  space,
  useTokens,
  type RarityTestQuestion,
  type RarityTestScreen as Screen,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposition } from '@/composition';
import { logError } from '@/diagnostics/log';
import { editionStrings } from '@/edition/edition';
import { rarityTestQuestionOf, useApplyRarityTest } from '@/mix/rarity-test';
import { useQueryParam } from '@/route-params';

/**
 * Settings › «Пройти тест ще раз»: the Rarity Test of the onboarding, drawn
 * afresh from the Mix. Its result overwrites the Rarity Range, from 1 (ADR 0156);
 * «ГОТОВО» goes back to Settings and «Перевірити рівень ще раз» draws a new
 * test, the result staying with its buttons off until it is drawn, and alive
 * again when the draw fails. Going back before the last answer sets nothing.
 * A draw with no Word goes back at once. Opened from the tab «Теми» (`?from=mix`) or from
 * the Feed's later question (`?from=feed`), its back link names that tab,
 * where it goes back to.
 */
export default function RarityTestScreen() {
  const { colors } = useTokens();
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const { rarityTest } = useComposition();
  const applyRarityTest = useApplyRarityTest();
  /** The test drawn last, and the round it was drawn for. */
  const [test, setTest] = useState<{ round: number; words: readonly RarityTestQuestion[] }>();
  /** How many times the test was started here, so «Перевірити рівень ще раз» draws anew. */
  const [round, setRound] = useState(0);
  /** The round whose draw failed, so the result before it comes back alive. */
  const [failed, setFailed] = useState<number>();
  /** Draws from the Rarity Test as it stands: a reopen gives a new one, which draws nothing until the next round. */
  const draw = useEffectEvent(() => rarityTest.draw());
  useEffect(() => {
    let open = true;
    draw()
      .then((drawn) => {
        if (!open) return;
        if (drawn.length === 0) router.back();
        else setTest({ round, words: drawn.map(rarityTestQuestionOf) });
      })
      .catch((error: unknown) => {
        logError('Could not draw the Rarity Test', error);
        if (!open) return;
        // The first draw has nothing to show; a later one leaves the result before it.
        if (round === 0) router.back();
        else setFailed(round);
      });
    return () => {
      open = false;
    };
  }, [router, round]);

  const back = () => {
    router.back();
  };
  const backLabel = backLabelFrom(useQueryParam('from'));
  const frame = ({ testID, footer, children }: Screen) => (
    <SafeAreaView
      testID={testID}
      edges={['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.top}>
        <BackLink testID="rarity-test-back" label={backLabel} onPress={back} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {children}
      </ScrollView>
      {/* The buttons sit on the home indicator's safe area, not a padding above it (XSettings t7). */}
      <View style={[styles.footer, { paddingBottom: Math.max(bottom, space[4]) }]}>{footer}</View>
    </SafeAreaView>
  );

  if (test === undefined)
    return frame({ testID: 'settings-rarity', footer: null, children: null });
  return (
    <RarityTestQuestions
      key={test.round}
      testID="settings-rarity"
      words={test.words}
      onApply={applyRarityTest}
      onDone={back}
      onAgain={() => {
        setRound((started) => started + 1);
      }}
      waiting={test.round !== round && failed !== round}
      frame={frame}
    />
  );
}

/** The back link names where the screen was opened from: a tab, or else Settings. */
function backLabelFrom(from: string | undefined): string {
  if (from === 'mix') return editionStrings.tabs.mix;
  if (from === 'feed') return editionStrings.tabs.home;
  return editionStrings.settings.title;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { paddingHorizontal: space[5], paddingTop: space[2] },
  // From the top, as in onboarding: centred, a question left a screen's half empty above it.
  content: {
    flexGrow: 1,
    gap: space[3],
    paddingHorizontal: space[5],
    paddingVertical: space[6],
  },
  footer: {
    paddingHorizontal: space[5],
    paddingTop: space[3],
    gap: space[4],
  },
});
