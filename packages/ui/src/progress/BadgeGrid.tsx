import type { BadgeFamily } from '@slovo/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { shortWordsHeld } from '../primitives/unwidowed';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { capitalMarkRoom, badgeGrid, badgeNewTag, typeStyle, roleTextSize } from '../tokens';
import type { BadgeMarkState } from './badge-mark-state';
import { BadgeMark } from './BadgeMark';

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
      /** An easier Badge of the same count comes first, so the mark stays locked (`Uall`). */
      readonly waits?: boolean;
    }
);

/** The mark's state of a Badge: earned, in progress by its fraction, or locked: not started, or waiting for an easier one. */
export function markStateOf(badge: BadgeGridItem): BadgeMarkState {
  if (badge.earned) return { kind: 'earned', isNew: badge.isNew };
  const { current, target } = badge.progress;
  return current > 0 && badge.waits !== true
    ? { kind: 'progress', fraction: Math.min(1, current / target) }
    : { kind: 'locked' };
}

/**
 * The Badges in rows, one group for each of the Edition's `families` in its
 * order, each Badge in its order, under the family's name and how many of it
 * are earned («3 з 5»); a family with no Badge shown is left out. An earned
 * Badge not yet opened carries «НОВА». A Badge is announced by its name, with
 * `statusOf` as its value, and pressing it calls `onPress`. On the Profile the
 * marks stand five to a row; on the Badges screen (`Uall`) three, each over
 * its name and `statusOf` (`badge-<id>-name`, `badge-<id>-status`), the names
 * all at one size.
 * With `counts` false («Без лічильників») a family's count is left out.
 * The marks carry the test IDs `badge-<id>-mark`, a family's count
 * `badge-family-<family>-count`.
 */
export function BadgeGrid<B extends BadgeGridItem>({
  families,
  badges,
  onPress,
  statusOf,
  size = 'profile',
  counts = true,
}: {
  families: readonly BadgeFamily[];
  badges: readonly B[];
  onPress: (badge: B) => void;
  /** What VoiceOver reads after a Badge's name, written under it on the Badges screen. */
  statusOf?: (badge: B) => string;
  size?: 'profile' | 'screen';
  /** Whether each family's head shows how many of it are earned. */
  counts?: boolean;
}) {
  const screen = size === 'screen';
  // The columns share the grid's width; until it is measured the marks take their plain side.
  const [width, setWidth] = useState(0);
  const { columns, gap } = screen
    ? { columns: badgeGrid.screen.columns, gap: badgeGrid.screen.columnGap }
    : badgeGrid;
  const plain = screen ? badgeGrid.screen.mark : badgeGrid.side;
  const column = width > 0 ? Math.floor((width - (columns - 1) * gap) / columns) : plain;
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const words = strings.settings.badges;
  const rows = families.flatMap((family) => {
    const members = badges.filter((badge) => badge.family === family.id);
    return members.length === 0 ? [] : [{ family, members }];
  });
  // Every name is as large as the widest word of them all lets it be. A number stands on a line
  // of its own: held to its word, «500 підтверджених» shrank every name of the screen.
  const nameWords = badges.flatMap(({ name }) => shortWordsHeld(name, false).split(' '));
  return (
    <View
      style={screen ? styles.screenGrid : styles.grid}
      onLayout={({ nativeEvent }) => {
        setWidth(nativeEvent.layout.width);
      }}
    >
      {rows.map(({ family, members }) => (
        <View key={family.id} style={screen ? styles.screenFamily : styles.family}>
          <View style={screen ? styles.screenHead : styles.head}>
            {screen && <View style={[styles.bar, { backgroundColor: colors.accent }]} />}
            {screen ? (
              // Whole words: on a narrow phone at a large text size «Підтверджені» broke inside itself.
              <View style={styles.screenName}>
                <WholeWordsText
                  accessibilityRole="header"
                  {...voice}
                  {...roleTextSize('badgeScreenFamily')}
                  text={family.name}
                  typeRole="badgeScreenFamily"
                  style={[typeStyle('badgeScreenFamily', tokens), { color: colors.ink }]}
                />
              </View>
            ) : (
              <Text
                accessibilityRole="header"
                {...voice}
                {...roleTextSize('badgeFamily')}
                style={[typeStyle('badgeFamily', tokens), { color: colors.muted }]}
              >
                {family.name}
              </Text>
            )}
            {counts && (
              <Text
                testID={`badge-family-${family.id}-count`}
                {...voice}
                numberOfLines={1}
                {...roleTextSize(screen ? 'badgesTotal' : 'badgeFamily')}
                style={[
                  typeStyle(screen ? 'badgesTotal' : 'badgeFamily', tokens),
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
          <View style={screen ? styles.columns : styles.marks}>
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
                  screen && [styles.column, { width: column }],
                  pressed && styles.pressed,
                ]}
              >
                <BadgeMark
                  testID={`badge-${badge.id}-mark`}
                  shape={family.shape}
                  tone={family.tone}
                  symbol={badge.symbol}
                  state={markStateOf(badge)}
                  size={screen ? Math.min(column, plain) : column}
                />
                {screen && (
                  // The name keeps whole words: a long one shrinks to its column rather than break.
                  <View style={styles.name}>
                    <WholeWordsText
                      {...roleTextSize('badgeCardName')}
                      testID={`badge-${badge.id}-name`}
                      lines={badgeGrid.screen.nameLines}
                      sharedWords={nameWords}
                      numbersHeld={false}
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
                {screen && statusOf !== undefined && (
                  <Text
                    {...roleTextSize('badgeCardStatus')}
                    testID={`badge-${badge.id}-status`}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    {...voice}
                    style={[
                      typeStyle('badgeCardStatus', tokens),
                      styles.caption,
                      styles.status,
                      {
                        marginTop: onScreen.statusTop - capitalMarkRoom('badgeCardStatus', tokens),
                        color: colors.muted,
                      },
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

const { screen: onScreen } = badgeGrid;

const styles = StyleSheet.create({
  grid: { gap: badgeGrid.familyGap },
  family: { gap: badgeGrid.headGap },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  screenHead: { flexDirection: 'row', alignItems: 'center', gap: onScreen.bar.gap },
  bar: {
    width: onScreen.bar.width,
    height: onScreen.bar.height,
    transform: [{ skewX: `${String(onScreen.bar.skew)}deg` }],
  },
  screenName: { flex: 1 },
  marks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: badgeGrid.gap,
    // A new mark's «НОВА» rises over the mark; the family's name above stays clear of it.
    paddingTop: badgeNewTag.rise,
  },
  screenGrid: { gap: onScreen.familyGap },
  screenFamily: { gap: onScreen.headGap },
  columns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: onScreen.columnGap,
    rowGap: onScreen.rowGap,
    // As on the profile's grid: «НОВА» keeps clear of the letters that hang under the name.
    paddingTop: badgeNewTag.rise,
  },
  column: { alignItems: 'center', gap: onScreen.textGap },
  caption: { textAlign: 'center' },
  // Stretched, so the name's line is the column's width.
  name: { alignSelf: 'stretch' },
  status: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: badgeGrid.pressedScale }] },
});
