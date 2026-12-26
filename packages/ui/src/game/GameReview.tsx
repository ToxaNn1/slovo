import { buildGameReview, stressLabel, type PlayedRound, type ReportableRound } from '@slovo/core';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { Icon } from '../primitives/Icon';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { minTouchTarget, pressedFade, reviewMark, space, typeStyle, roleTextSize } from '../tokens';

/**
 * The Game Review under the result, «Огляд раундів» (spec #1880, D11): every Round of the
 * Game just over, in order, as the Core's rows, a red ✓ or an ink ✗ and
 * the word. A row neither expands nor opens the Entry; VoiceOver reads its
 * number, its word and whether it was right. With `onReportRound`, a pick
 * Round's row ends in a quiet flag, «Погане питання?» to VoiceOver, that reports its options
 * (ticket #2697), and a line under the title says what the flag is for (owner 26.12).
 */
export function GameReview({
  rounds,
  onReportRound,
  onTitleLayout,
}: {
  rounds: readonly PlayedRound[];
  /** «Погане питання?» of a pick Round; no button when left out, as while Mistake Reports are off. */
  onReportRound?: ((round: ReportableRound) => void) | undefined;
  /** The height of «Огляд раундів» and the line under it over the rows, as laid out. */
  onTitleLayout?: (height: number) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const { review } = strings.game;
  const rows = useMemo(() => buildGameReview(rounds), [rounds]);
  const flagged =
    onReportRound !== undefined && rows.some(({ reportable }) => reportable !== undefined);
  return (
    <View testID="game-review" style={styles.review}>
      <View onLayout={({ nativeEvent }) => onTitleLayout?.(nativeEvent.layout.height)}>
        <Text
          {...roleTextSize('reviewTitle')}
          accessibilityRole="header"
          {...voice}
          style={[typeStyle('reviewTitle', tokens), styles.title, { color: colors.ink }]}
        >
          {strings.game.finals.review}
        </Text>
        {flagged && (
          <Text
            {...roleTextSize('meta')}
            {...voice}
            style={[typeStyle('meta', tokens), styles.hint, { color: colors.muted }]}
          >
            {strings.mistakeReport.reviewHint}
          </Text>
        )}
      </View>
      {rows.map(({ number, right, word, reportable }) => (
        <View key={number} style={[styles.row, { borderColor: colors.line }]}>
          <View
            testID={`game-review-row-${String(number)}`}
            accessible
            accessibilityLabel={[
              String(number),
              stressLabel(strings.wordCard, word.text, word.stressedVowels),
              right ? review.right : review.wrong,
            ].join(', ')}
            {...voice}
            style={styles.head}
          >
            <ReviewMark number={number} right={right} />
            <Text
              {...roleTextSize('reviewWord')}
              style={[typeStyle('reviewWord', tokens), styles.text, { color: colors.ink }]}
            >
              {word.text}
            </Text>
          </View>
          {onReportRound === undefined || reportable === undefined ? null : (
            <Pressable
              testID={`game-review-report-${String(number)}`}
              accessibilityRole="button"
              accessibilityLabel={strings.mistakeReport.roundAction}
              {...voice}
              onPress={() => {
                onReportRound(reportable);
              }}
              style={({ pressed }) => [styles.report, pressed && { opacity: pressedFade }]}
            >
              <Icon name="flag" size={reviewMark.flag} color={colors.muted} />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

/** The red ✓ of a right Round or the ink ✗ of a wrong one. */
function ReviewMark({ number, right }: { number: number; right: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const keyInk = useSchemeColors('light').ink;
  return (
    <View
      testID={`game-review-mark-${String(number)}`}
      style={[styles.mark, { backgroundColor: right ? colors.accent : colors.ink }]}
    >
      <Text
        {...roleTextSize('reviewMark')}
        style={[typeStyle('reviewMark', tokens), { color: right ? keyInk : colors.background }]}
      >
        {right ? '✓' : '✗'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  review: { alignSelf: 'stretch', marginTop: space[4] },
  title: { marginBottom: space[1] },
  hint: { marginBottom: space[1] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  head: {
    flex: 1,
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
  },
  text: { flex: 1, gap: space[1] },
  // A touch target wide, its glyph flush with the row's end.
  report: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  mark: {
    width: reviewMark.side,
    height: reviewMark.side,
    borderRadius: reviewMark.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
