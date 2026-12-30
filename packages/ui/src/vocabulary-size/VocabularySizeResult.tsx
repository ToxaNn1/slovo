import { sentences } from '@slovo/core';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { Button } from '../primitives/Button';
import { DigitText } from '../primitives/DigitText';
import { useTapHold } from '../primitives/useTapHold';
import { motion, roleTextSize, space, typeStyle, vocabularySizeLayout } from '../tokens';

const { result } = vocabularySizeLayout;

/**
 * The Vocabulary Size Test's result: «Ти знаєш близько», the estimate big,
 * «із 18 тисяч слів SLOVO», a slanted bar of the estimate out of the total,
 * the change from the last result if there was one, the Rarity Range it set,
 * and «Поділитися» (while sharing is on offer) over «Готово». VoiceOver reads
 * the lead, the number and the total as one sentence.
 */
export function VocabularySizeResult({
  lead,
  estimate,
  of,
  share,
  change,
  rarity,
  shareLabel,
  done,
  onShare,
  onDone,
  bottomInset,
  testID,
}: {
  lead: string;
  /** The estimate as text, «7 000». */
  estimate: string;
  /** «із 18 тисяч слів SLOVO» */
  of: string;
  /** The estimate's share of the total, 0 to 1, as the bar fills. */
  share: number;
  /** «+1 000 від минулого разу, 25 листопада», none for a first result. */
  change: string | undefined;
  /** «Рідкість тепер: 1–3» */
  rarity: string;
  shareLabel: string;
  done: string;
  /** None while Share Cards aren't on offer. */
  onShare: (() => void) | undefined;
  onDone: () => void;
  bottomInset: number;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  // The buttons stand where the last list's «Далі» stood: a fast second tap on it never leaves this screen unseen.
  const hold = useTapHold(motion.tapHold.duration, true, true);
  const filled = `${String(Math.round(100 * Math.min(Math.max(share, 0), 1)))}%` as const;
  return (
    <View testID={testID} style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View
          accessible
          accessibilityLabel={sentences([`${lead} ${estimate} ${of}`])}
          {...voice}
          style={styles.estimate}
        >
          <Text
            {...roleTextSize('vocabularySizeLead')}
            style={[typeStyle('vocabularySizeLead', tokens), { color: colors.ink }]}
          >
            {lead}
          </Text>
          <DigitText
            {...roleTextSize('vocabularySizeNumber')}
            testID={`${testID}-estimate`}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[typeStyle('vocabularySizeNumber', tokens), { color: colors.accentText }]}
          >
            {estimate}
          </DigitText>
          <Text
            {...roleTextSize('vocabularySizeLead')}
            style={[typeStyle('vocabularySizeLead', tokens), { color: colors.ink }]}
          >
            {of}
          </Text>
        </View>
        <View
          style={[styles.bar, { backgroundColor: colors.silhouette }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={[styles.barFill, { width: filled, backgroundColor: colors.accent }]} />
        </View>
        {change !== undefined && (
          <Text
            {...roleTextSize('hubCardLine')}
            {...voice}
            testID={`${testID}-change`}
            style={[typeStyle('hubCardLine', tokens), { color: colors.ink }]}
          >
            {change}
          </Text>
        )}
        <Text
          {...roleTextSize('hubCardLine')}
          {...voice}
          style={[typeStyle('hubCardLine', tokens), { color: colors.muted }]}
        >
          {rarity}
        </Text>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, space[4]) }]}>
        {onShare !== undefined && (
          <Button
            variant="neutral"
            label={shareLabel}
            onPress={() => {
              hold(onShare);
            }}
            testID={`${testID}-share`}
          />
        )}
        <Button
          variant="primary"
          label={done}
          onPress={() => {
            hold(onDone);
          }}
          testID={`${testID}-done`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: result.gap,
    paddingHorizontal: space[5],
    paddingVertical: space[6],
  },
  estimate: { gap: space[2] },
  bar: { height: result.barHeight, overflow: 'hidden', transform: [{ skewX: result.barSkew }] },
  barFill: { height: '100%' },
  footer: { paddingHorizontal: space[5], paddingTop: space[3], gap: space[3] },
});
