import type { BadgeFamily } from '@slovo/contracts';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  capitalMarkRoom,
  badgeGrid,
  badgeNewTag,
  badgeShelf,
  profileCards,
  roleTextSize,
  typeStyle,
} from '../tokens';
import { markStateOf, type BadgeGridItem } from './BadgeGrid';
import { BadgeMark } from './BadgeMark';
import { useProfileCompact } from './raised';
import { SlantedBar } from './SlantedBar';

/** «10 підтверджених» with its number on a line of its own, as the board: held to its long word, it would shrink the name. */
const numberOnItsLine = (name: string) => name.replace(/^(\d+) /, '$1\n');

/** Whether the Badge wears its «НОВА». */
const isNew = (badge: BadgeGridItem) => {
  const state = markStateOf(badge);
  return state.kind === 'earned' && state.isNew;
};

/** The mark of a Badge in its family's shape and tone. */
function Mark({
  badge,
  families,
  size,
}: {
  badge: BadgeGridItem;
  families: readonly BadgeFamily[];
  size: number;
}) {
  const family = families.find(({ id }) => id === badge.family);
  return (
    <BadgeMark
      testID={`badge-${badge.id}-mark`}
      shape={family?.shape ?? 'circle'}
      tone={family?.tone ?? 'ink'}
      symbol={badge.symbol}
      state={markStateOf(badge)}
      size={size}
    />
  );
}

/**
 * The Badge nearest to earned as a card (`Ufull`): its mark beside «Наступна»,
 * its name, the slanted bar of its progress and the `note` that counts it;
 * without a `note`, as with the counters hidden, no bar either.
 */
export function NextBadgeCard<B extends BadgeGridItem & { readonly earned: false }>({
  badge,
  families,
  label,
  note,
  onPress,
}: {
  badge: B;
  families: readonly BadgeFamily[];
  label: string;
  note: string | undefined;
  onPress: (badge: B) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const compact = useProfileCompact();
  const { current, target } = badge.progress;
  return (
    <PressedTile
      testID={`badge-${badge.id}`}
      radius={profileCards.radius}
      accessibilityLabel={[label, badge.name, note].filter(Boolean).join(', ')}
      onPress={() => {
        onPress(badge);
      }}
      faceStyle={styles.next}
    >
      <Mark
        badge={badge}
        families={families}
        size={compact ? profileCards.next.compactMark : profileCards.next.mark}
      />
      <View style={styles.nextLines}>
        <Text
          {...roleTextSize('nextBadgeLabel')}
          {...voice}
          style={[typeStyle('nextBadgeLabel', tokens), { color: colors.muted }]}
        >
          {label}
        </Text>
        <WholeWordsText
          {...roleTextSize('nextBadgeName')}
          {...voice}
          testID="profile-next-badge-name"
          text={badge.name}
          typeRole="nextBadgeName"
          style={[typeStyle('nextBadgeName', tokens), { color: colors.ink }]}
        />
        {note !== undefined && (
          <>
            <SlantedBar
              testID="profile-next-badge-bar"
              fraction={Math.min(1, Math.max(0, current / target))}
            />
            <Text
              {...roleTextSize('profileNote')}
              {...voice}
              testID="profile-next-badge-note"
              style={[typeStyle('profileNote', tokens), { color: colors.muted }]}
            >
              {note}
            </Text>
          </>
        )}
      </View>
    </PressedTile>
  );
}

/**
 * Badges three to a row under a `heading`, with a `count` at its far end
 * (`Ufull`): each mark over its name, whose words stay whole, and the
 * `noteOf` it, its date or how far it has come. Each is a button that calls
 * `onPress`, read as its name with the note as its value.
 */
export function BadgeShelf<B extends BadgeGridItem>({
  heading,
  count,
  badges,
  families,
  noteOf,
  onPress,
  testID,
}: {
  heading: string;
  count?: string | undefined;
  badges: readonly B[];
  families: readonly BadgeFamily[];
  noteOf: (badge: B) => string | undefined;
  onPress: (badge: B) => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const compact = useProfileCompact();
  const rows = Array.from({ length: Math.ceil(badges.length / badgeShelf.columns) }, (_, row) =>
    badges.slice(row * badgeShelf.columns, (row + 1) * badgeShelf.columns),
  );
  return (
    <View testID={testID}>
      <View style={styles.head}>
        <Text
          accessibilityRole="header"
          {...roleTextSize('shelfHeading')}
          {...voice}
          style={[typeStyle('shelfHeading', tokens), styles.heading, { color: colors.ink }]}
        >
          {heading}
        </Text>
        {count !== undefined && (
          <Text
            {...roleTextSize('profileNote')}
            {...voice}
            testID={`${testID}-count`}
            style={[typeStyle('profileNote', tokens), { color: colors.muted }]}
          >
            {count}
          </Text>
        )}
      </View>
      {/* A new Badge's «НОВА» stands over its mark, so the first row gives it room under the heading. */}
      <View style={[styles.rows, badges.slice(0, badgeShelf.columns).some(isNew) && styles.tagged]}>
        {rows.map((row) => (
          <View key={row[0]?.id} style={styles.row}>
            {row.map((badge) => {
              const note = noteOf(badge);
              return (
                <Pressable
                  key={badge.id}
                  testID={`badge-${badge.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={badge.name}
                  accessibilityValue={note === undefined ? undefined : { text: note }}
                  {...voice}
                  onPress={() => {
                    onPress(badge);
                  }}
                  style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
                >
                  <Mark
                    badge={badge}
                    families={families}
                    size={compact ? badgeShelf.compactMark : badgeShelf.mark}
                  />
                  {/* Stretched, so the name's line is the column's width. */}
                  <View style={styles.name}>
                    <WholeWordsText
                      {...roleTextSize('shelfName')}
                      {...voice}
                      testID={`badge-${badge.id}-name`}
                      text={numberOnItsLine(badge.name)}
                      typeRole="shelfName"
                      style={[
                        typeStyle('shelfName', tokens),
                        styles.caption,
                        { color: colors.ink },
                      ]}
                    />
                  </View>
                  {note !== undefined && (
                    <Text
                      {...roleTextSize('shelfNote')}
                      {...voice}
                      testID={`badge-${badge.id}-note`}
                      style={[
                        typeStyle('shelfNote', tokens),
                        styles.caption,
                        {
                          paddingTop: badgeShelf.noteTop + capitalMarkRoom('shelfNote', tokens),
                          color: colors.muted,
                        },
                      ]}
                    >
                      {note}
                    </Text>
                  )}
                </Pressable>
              );
            })}
            {/* A row short of three keeps its Badges under the columns above. */}
            {Array.from({ length: badgeShelf.columns - row.length }, (_, index) => (
              <View key={index} style={styles.badge} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: profileCards.next.gap,
    paddingHorizontal: profileCards.next.paddingX,
    paddingTop: profileCards.next.paddingTop,
    paddingBottom: profileCards.next.paddingBottom,
  },
  nextLines: { flex: 1, minWidth: 0, gap: profileCards.next.lines },
  // At the largest text sizes «6 з 21» goes under the heading rather than past the screen's edge.
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: badgeShelf.gap,
    paddingTop: badgeShelf.headTop,
    paddingBottom: badgeShelf.headBottom,
  },
  heading: { flexShrink: 1 },
  rows: { gap: badgeShelf.rowGap },
  tagged: { paddingTop: badgeNewTag.rise },
  row: { flexDirection: 'row', gap: badgeShelf.gap },
  badge: { flex: 1, minWidth: 0, alignItems: 'center' },
  name: { alignSelf: 'stretch', paddingTop: badgeShelf.nameTop },
  caption: { textAlign: 'center' },
  pressed: { transform: [{ scale: badgeGrid.pressedScale }] },
});
