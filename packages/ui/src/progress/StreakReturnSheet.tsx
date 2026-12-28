import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Button, ButtonsInSheet } from '../primitives/Button';
import { SheetTitle } from '../primitives/SheetParts';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import { space, STACK_AT_FONT_SCALE, statsSheetLayout, typeStyle, roleTextSize } from '../tokens';

/**
 * The sheet «Повернути серію?» over the Feed (ADR 0244): the Streak one
 * missed day broke as the stats sheet draws the Streak, a big red number with
 * «дні поспіль» and «було до вчора» under it on the ink card, the text that
 * says why it stopped and how often it returns, then «Повернути 23 дні»,
 * which asks `onReturn`, and «Почати нову», which asks `onStartNew`, as a tap
 * beside the sheet does. At the largest text sizes the number stacks over
 * its words and the text scrolls, the buttons stay below.
 */
export function StreakReturnSheet({
  visible,
  streak,
  onReturn,
  onStartNew,
}: {
  visible: boolean;
  /** The Streak the return brings back. */
  streak: number;
  onReturn: () => void;
  onStartNew: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count } = useEdition();
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  const words = strings.stats.streakReturn;
  const streakWords = count(strings.stats.streak, streak);
  return (
    <BottomSheet visible={visible} onClose={onStartNew} testID="streak-return">
      <SheetTitle>{words.title}</SheetTitle>
      <SheetScrollView testID="streak-return-scroll" contentContainerStyle={styles.content}>
        <View
          testID="streak-return-streak"
          accessible
          accessibilityLabel={[String(streak), streakWords, words.until].join(', ')}
          {...voice}
          style={[styles.streak, stacked && styles.stacked, { backgroundColor: colors.panel }]}
        >
          <Text
            {...roleTextSize('statsStreak')}
            style={[typeStyle('statsStreak', tokens), { color: colors.panelAccent }]}
          >
            {streak}
          </Text>
          <View style={stacked ? styles.wordsStacked : styles.words}>
            <WholeWordsText
              {...roleTextSize('statsStreakLabel')}
              text={streakWords}
              typeRole="statsStreakLabel"
              style={[typeStyle('statsStreakLabel', tokens), { color: colors.onPanel }]}
            />
            <Text
              {...roleTextSize('statsNote')}
              {...voice}
              style={[typeStyle('statsNote', tokens), styles.until, { color: colors.onPanel }]}
            >
              {words.until}
            </Text>
          </View>
        </View>
        <Text
          {...roleTextSize('statsLine')}
          testID="streak-return-text"
          {...voice}
          style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
        >
          {words.text}
        </Text>
      </SheetScrollView>
      <ButtonsInSheet>
        <View style={styles.buttons}>
          <Button
            testID="streak-return-accept"
            label={count(words.accept, streak)}
            onPress={onReturn}
          />
          <Button
            testID="streak-return-new"
            variant="neutral"
            label={words.startNew}
            onPress={onStartNew}
          />
        </View>
      </ButtonsInSheet>
    </BottomSheet>
  );
}

const card = statsSheetLayout;

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space[1],
    paddingTop: space[4],
    paddingBottom: space[4],
    gap: card.gap,
  },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: card.streakCard.gap,
    padding: card.streakCard.padding,
    borderRadius: card.streakCard.radius,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: space[2] },
  words: { flex: 1, gap: space[1] },
  // Stretched, so the label's line is the card's width.
  wordsStacked: { alignSelf: 'stretch', gap: space[1] },
  until: { opacity: 0.8 },
  buttons: { gap: space[3], paddingHorizontal: space[1] },
});
