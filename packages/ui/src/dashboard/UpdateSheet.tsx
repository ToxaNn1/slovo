import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Button, ButtonsInSheet } from '../primitives/Button';
import { Mascot } from '../primitives/Mascot';
import { SheetTitle } from '../primitives/SheetParts';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import {
  roleTextSize,
  space,
  STACK_AT_FONT_SCALE,
  statsSheetLayout,
  typeStyle,
  updateSheetMascot,
} from '../tokens';

/**
 * The sheet «Є нова версія!» over the Dashboard, below the soft minimum of the
 * force update (ADR 0089), drawn as «Повернути серію?» is: the Mascot beside
 * the news on the ink card, the line that says what an update gives and that
 * nothing is lost, then «Оновити», which asks `onUpdate`, and «Пізніше», which
 * asks `onLater`, as a tap beside the sheet does. At the largest text sizes the
 * Mascot stacks over its words and the text scrolls, the buttons stay below.
 */
export function UpdateSheet({
  visible,
  onUpdate,
  onLater,
}: {
  visible: boolean;
  onUpdate: () => void;
  onLater: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const light = useSchemeColors('light');
  // The news stand on ink: the light Theme's own, or the raised tile where the ground is dark.
  const plate = tokens.colorScheme === 'light' ? light.ink : colors.tile;
  const { strings, voice } = useEdition();
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  const { sheet, button } = strings.forceUpdate;
  return (
    <BottomSheet visible={visible} onClose={onLater} testID="force-update-sheet">
      <SheetTitle>{sheet.title}</SheetTitle>
      <SheetScrollView testID="force-update-scroll" contentContainerStyle={styles.content}>
        <View
          testID="force-update-news"
          accessible
          accessibilityLabel={[sheet.news, sheet.waiting].join(', ')}
          {...voice}
          style={[styles.news, stacked && styles.stacked, { backgroundColor: plate }]}
        >
          <View style={styles.mascot}>
            <Mascot state="happy" ground="ink" width={updateSheetMascot} />
          </View>
          <View style={stacked ? styles.wordsStacked : styles.words}>
            <WholeWordsText
              {...roleTextSize('statsStreakLabel')}
              text={sheet.news}
              typeRole="statsStreakLabel"
              style={[typeStyle('statsStreakLabel', tokens), { color: light.background }]}
            />
            <Text
              {...roleTextSize('statsNote')}
              {...voice}
              style={[typeStyle('statsNote', tokens), styles.waiting, { color: light.background }]}
            >
              {sheet.waiting}
            </Text>
          </View>
        </View>
        <Text
          {...roleTextSize('statsLine')}
          testID="force-update-text"
          {...voice}
          style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
        >
          {sheet.text}
        </Text>
      </SheetScrollView>
      <ButtonsInSheet>
        <View style={styles.buttons}>
          <Button testID="force-update-store" label={button} onPress={onUpdate} />
          <Button
            testID="force-update-dismiss"
            variant="neutral"
            label={sheet.later}
            onPress={onLater}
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
  news: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: card.streakCard.gap,
    padding: card.streakCard.padding,
    borderRadius: card.streakCard.radius,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: space[2] },
  // Takes back the room the Mascot keeps around its figure.
  mascot: { margin: 0 - space[4] },
  words: { flex: 1, gap: space[1] },
  // Stretched, so the label's line is the card's width.
  wordsStacked: { alignSelf: 'stretch', gap: space[1] },
  waiting: { opacity: 0.8 },
  buttons: { gap: space[3], paddingHorizontal: space[1] },
});
