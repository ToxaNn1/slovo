import type { BadgeFamily } from '@slovo/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { badgeGrid, badgeNewTag, fontScaleCap, roleSize, typeStyle, roleTextSize } from '../tokens';
import { BadgeMark, type BadgeMarkState } from './BadgeMark';

/** What the grid shows of one Badge: earned and maybe new, or not yet, with its progress. */
export type BadgeGridItem = {
  readonly id: string;
  readonly name: string;
  /** The id of the Badge's family. */
  readonly family: string;
  readonly symbol: string;
} & (
  | { readonly earned: true; readonly isNew: boolean }
  | {
      readonly earned: false;
      readonly progress: { readonly current: number; readonly target: number };
    }
);

/** The mark's state of a Badge: earned, in progress by its fraction, or not started. */
export function markStateOf(badge: BadgeGridItem): BadgeMarkState {
  if (badge.earned) return { kind: 'earned', isNew: badge.isNew };
  const { current, target } = badge.progress;
  return current > 0
    ? { kind: 'progress', fraction: Math.min(1, current / target) }
    : { kind: 'locked' };
}

/**
 * The Badges in rows, one row for each of the Edition's `families` in its
 * order, each Badge in its order, under the family's name and how many of it
 * are earned («3 з 5»); a family with no Badge shown is left out. A mark
 * takes its family's shape and tone; one not yet earned is a silhouette,
 * filled by its progress; an earned one not yet opened carries «НОВА». A
 * Badge is announced by its name, with `statusOf` as its value, and pressing
 * it calls `onPress`. On the Profile the marks stand five to a row; on the
 * Badges screen each Badge is a card: its mark at 96 over its
 * name, `conditionOf` and `statusOf` (`badge-<id>-name`,
 * `badge-<id>-condition`, `badge-<id>-status`).
 * With `counts` false («Без лічильників») a family's count is left out.
 * The marks carry the test IDs `badge-<id>-mark`, a family's count
 * `badge-family-<family>-count`.
 */
export function BadgeGrid<B extends BadgeGridItem>({
  families,
  badges,
  onPress,
  statusOf,
  conditionOf,
  size = 'profile',
  counts = true,
}: {
  families: readonly BadgeFamily[];
  badges: readonly B[];
  onPress: (badge: B) => void;
  /** What VoiceOver reads after a Badge's name, such as how far its condition has come. */
  statusOf?: (badge: B) => string;
  /** What a Badge's condition asks, written under its mark on the Badges screen. */
  conditionOf?: (badge: B) => string;
  size?: 'profile' | 'screen';
  /** Whether each family's head shows how many of it are earned. */
  counts?: boolean;
}) {
  const screen = size === 'screen';
  // The cards' texts stop growing at 1.3×, and every card is as tall as its texts at that size.
  const { fontScale } = useWindowDimensions();
  const cardStyle = { height: cardHeight(Math.min(fontScale, fontScaleCap.number)) };
  // The Profile's marks fill five columns of the grid's width, as the board's
  // `repeat(5, 1fr)`; until the grid is measured they take the plain side.
  const [width, setWidth] = useState(0);
  const side =
    width > 0
      ? Math.floor((width - (badgeGrid.columns - 1) * badgeGrid.gap) / badgeGrid.columns)
      : badgeGrid.side;
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const words = strings.settings.badges;
  const rows = families.flatMap((family) => {
    const members = badges.filter((badge) => badge.family === family.id);
    return members.length === 0 ? [] : [{ family, members }];
  });
  return (
    <View
      style={screen ? styles.screenGrid : styles.grid}
      onLayout={
        screen
          ? undefined
          : ({ nativeEvent }) => {
              setWidth(nativeEvent.layout.width);
            }
      }
    >
      {rows.map(({ family, members }) => (
        <View key={family.id} style={screen ? styles.screenFamily : styles.family}>
          <View style={screen ? styles.screenHead : styles.head}>
            <Text
              accessibilityRole="header"
              {...voice}
              {...roleTextSize(screen ? 'badgeScreenFamily' : 'badgeFamily')}
              style={[
                typeStyle(screen ? 'badgeScreenFamily' : 'badgeFamily', tokens),
                { color: screen ? colors.ink : colors.muted },
              ]}
            >
              {family.name}
            </Text>
            {counts && (
              <Text
                testID={`badge-family-${family.id}-count`}
                {...voice}
                numberOfLines={1}
                {...roleTextSize(screen ? 'progressCount' : 'badgeFamily')}
                style={[
                  typeStyle(screen ? 'progressCount' : 'badgeFamily', tokens),
                  { color: colors.muted },
                ]}
              >
                {fill(words.earnedOf, {
                  earned: String(members.filter(({ earned }) => earned).length),
                  total: String(members.length),
                })}
              </Text>
            )}
          </View>
          <View style={screen ? styles.cards : styles.marks}>
            {members.map((badge) => (
              <Pressable
                key={badge.id}
                testID={`badge-${badge.id}`}
                accessibilityRole="button"
                accessibilityLabel={badge.name}
                accessibilityValue={statusOf === undefined ? undefined : { text: statusOf(badge) }}
                {...voice}
                onPress={() => {
                  onPress(badge);
                }}
                style={({ pressed }) => [
                  screen && [
                    styles.card,
                    cardStyle,
                    {
                      backgroundColor: colors.tile,
                      borderColor: colors.line,
                      boxShadow: `0 ${String(badgeGrid.card.edge)}px 0 ${colors.tileEdge}`,
                    },
                  ],
                  pressed && styles.pressed,
                ]}
              >
                <BadgeMark
                  testID={`badge-${badge.id}-mark`}
                  shape={family.shape}
                  tone={family.tone}
                  symbol={badge.symbol}
                  state={markStateOf(badge)}
                  size={screen ? badgeGrid.card.mark : side}
                />
                {screen && (
                  // The name keeps whole words: «Серія» shrinks to its line rather than break.
                  <View style={styles.name}>
                    <WholeWordsText
                      {...roleTextSize('badgeCardName')}
                      testID={`badge-${badge.id}-name`}
                      lines={badgeGrid.card.lines.name}
                      {...voice}
                      text={badge.name}
                      typeRole="badgeCardName"
                      style={[
                        typeStyle('badgeCardName', tokens),
                        styles.caption,
                        { color: colors.ink },
                      ]}
                    />
                  </View>
                )}
                {screen && conditionOf !== undefined && (
                  <Text
                    {...roleTextSize('badgeCardCondition')}
                    testID={`badge-${badge.id}-condition`}
                    numberOfLines={badgeGrid.card.lines.condition}
                    {...voice}
                    style={[
                      typeStyle('badgeCardCondition', tokens),
                      styles.caption,
                      { color: colors.muted },
                    ]}
                  >
                    {conditionOf(badge)}
                  </Text>
                )}
                {screen && statusOf !== undefined && (
                  <Text
                    {...roleTextSize('badgeCardStatus')}
                    testID={`badge-${badge.id}-status`}
                    numberOfLines={badgeGrid.card.lines.status}
                    {...voice}
                    style={[
                      typeStyle('badgeCardStatus', tokens),
                      styles.caption,
                      { color: badge.earned ? colors.ink : colors.muted },
                    ]}
                  >
                    {statusOf(badge)}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * One height for every Badge card on the Badges screen (owner, 29.11): the
 * padding, the mark and each text at its most lines at the `scale` the texts
 * are drawn at, with the gaps between.
 */
const cardHeight = (scale: number) =>
  badgeGrid.card.paddingTop +
  badgeGrid.card.mark +
  scale *
    (badgeGrid.card.lines.name * roleSize('badgeCardName').lineHeight +
      badgeGrid.card.lines.condition * roleSize('badgeCardCondition').lineHeight +
      badgeGrid.card.lines.status * roleSize('badgeCardStatus').lineHeight) +
  3 * badgeGrid.card.gap +
  badgeGrid.card.paddingBottom +
  2 * badgeGrid.card.border;

const styles = StyleSheet.create({
  grid: { gap: badgeGrid.familyGap },
  family: { gap: badgeGrid.headGap },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  screenHead: { flexDirection: 'row', alignItems: 'baseline', gap: badgeGrid.screen.headNameGap },
  marks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: badgeGrid.gap,
    // A new mark's «НОВА» rises over the mark; the family's name above stays clear of it.
    paddingTop: badgeNewTag.rise,
  },
  screenGrid: { gap: badgeGrid.screen.familyGap },
  screenFamily: { gap: badgeGrid.screen.headGap },
  // Cards stop at their width on a wide screen (414+ pt): the rows stand centred, not pinned left (#2257).
  cards: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: badgeGrid.screen.cardGap,
  },
  card: {
    flexBasis: badgeGrid.card.basis,
    flexGrow: 1,
    maxWidth: badgeGrid.card.width,
    alignItems: 'center',
    gap: badgeGrid.card.gap,
    paddingTop: badgeGrid.card.paddingTop,
    paddingHorizontal: badgeGrid.card.paddingX,
    paddingBottom: badgeGrid.card.paddingBottom,
    borderRadius: badgeGrid.card.radius,
    borderWidth: badgeGrid.card.border,
  },
  caption: { textAlign: 'center' },
  // Stretched, so the name's line is the card's width.
  name: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: badgeGrid.pressedScale }] },
});
