import type { BadgeFamily } from '@slovo/contracts';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { badgeFamilies, fontScaleCap, STACK_AT_FONT_SCALE, typeStyle } from '../tokens';
import { useTextScale } from '../text-scale';
import type { BadgeGridItem } from './BadgeGrid';
import { BadgeMark } from './BadgeMark';

/**
 * The Badge families overview heading the Badges screen (`XBadges` fams): a card for each of the Edition's `families` that holds a Badge,
 * in its order, in a row that scrolls sideways. A card shows the family's
 * mark (its shape and tone, earned, with its first Badge's symbol), its name
 * as a header, how many Badges it holds («5 відзнак»), its description and
 * its shape («ФОРМА · Шестикутник»). Test IDs: `badge-families-<family>`,
 * with `-count`, `-description`, `-shape` and the mark `-mark`.
 */
export function BadgeFamilies({
  families,
  badges,
  inset = 0,
}: {
  families: readonly BadgeFamily[];
  badges: readonly BadgeGridItem[];
  /**
   * The screen's side padding, which the row reaches past to the screen's edges
   * and keeps inside its scroll, so a card is cut at the edge, not the padding.
   */
  inset?: number;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count } = useEdition();
  const words = strings.settings.badges.families;
  // At a large text size the name stands under the mark, on the card's whole width, and the
  // texts stop growing, so no word of a card breaks (#2257).
  const fontScale = useTextScale();
  const stacked = fontScale >= STACK_AT_FONT_SCALE;
  const cards = families.flatMap((family) => {
    const members = badges.filter((badge) => badge.family === family.id);
    const first = members[0];
    return first === undefined ? [] : [{ family, size: members.length, symbol: first.symbol }];
  });
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      testID="badge-families"
      horizontal
      style={{ marginHorizontal: -inset }}
      contentContainerStyle={[styles.row, { paddingHorizontal: inset }]}
    >
      {cards.map(({ family, size, symbol }) => {
        const id = `badge-families-${family.id}`;
        return (
          <View
            key={family.id}
            testID={id}
            style={[
              styles.card,
              {
                backgroundColor: colors.tile,
                borderColor: colors.line,
                boxShadow: `0 ${String(badgeFamilies.edge)}px 0 ${colors.tileEdge}`,
              },
            ]}
          >
            <View style={stacked ? styles.stackedHead : styles.head}>
              <BadgeMark
                testID={`${id}-mark`}
                shape={family.shape}
                tone={family.tone}
                symbol={symbol}
                state={{ kind: 'earned', isNew: false }}
                size={badgeFamilies.mark}
              />
              <View style={stacked ? styles.stackedName : styles.name}>
                <WholeWordsText
                  accessibilityRole="header"
                  {...voice}
                  lines={badgeFamilies.nameLines}
                  maxFontSizeMultiplier={fontScaleCap.number}
                  text={family.name}
                  typeRole="badgeFamilyName"
                  style={[typeStyle('badgeFamilyName', tokens), { color: colors.ink }]}
                />
                <Text
                  testID={`${id}-count`}
                  {...voice}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={fontScaleCap.number}
                  style={[typeStyle('progressCount', tokens), { color: colors.muted }]}
                >
                  {count(words.count, size)}
                </Text>
              </View>
            </View>
            <Text
              testID={`${id}-description`}
              {...voice}
              maxFontSizeMultiplier={fontScaleCap.text}
              style={[typeStyle('badgeFamilyText', tokens), { color: colors.ink }]}
            >
              {family.description}
            </Text>
            <View testID={`${id}-shape`} style={[styles.shape, { borderTopColor: colors.line }]}>
              <Text
                {...voice}
                maxFontSizeMultiplier={fontScaleCap.number}
                style={[typeStyle('badgeFamilyLabel', tokens), { color: colors.muted }]}
              >
                {words.shape}
              </Text>
              <Text
                {...voice}
                maxFontSizeMultiplier={fontScaleCap.number}
                style={[typeStyle('progressCount', tokens), { color: colors.ink }]}
              >
                {words.shapes[family.shape]}
              </Text>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: badgeFamilies.cardGap, paddingBottom: badgeFamilies.edge },
  card: {
    width: badgeFamilies.width,
    gap: badgeFamilies.gap,
    padding: badgeFamilies.padding,
    borderRadius: badgeFamilies.radius,
    borderWidth: badgeFamilies.rule,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: badgeFamilies.headGap },
  name: { flex: 1, gap: badgeFamilies.nameGap },
  stackedHead: { gap: badgeFamilies.headGap },
  stackedName: { alignSelf: 'stretch', gap: badgeFamilies.nameGap },
  shape: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: badgeFamilies.shapeGap,
    paddingTop: badgeFamilies.shapeTop,
    borderTopWidth: badgeFamilies.rule,
  },
});
