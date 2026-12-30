import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '../primitives/Icon';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  pressedFade,
  profileCard,
  profileScreen,
  roleTextSize,
  tightLineDrop,
  typeStyle,
} from '../tokens';
import { EmphasisedText } from './EmphasisedText';
import { useProfileCompact, useRaised } from './raised';
import { SlantedSegments } from './SlantedBar';

/** The Level on the Profile's card: its label, how far the next one is, and the line that says it. */
export interface ProfileCardLevel {
  /** «Рівень 7 · Читач». */
  readonly chip: string;
  /** How much of the way to the next Level is done, 0 to 1. */
  readonly fraction: number;
  /** «Ще 320 XP до рівня 8», with its `xp` set bold. */
  readonly left: { readonly text: string; readonly xp: string };
}

/** The reader on the Profile's card: the name, or the invitation to add one; a tap opens the name sheet. */
export interface ProfileCardReader {
  readonly name: string | undefined;
  readonly invitation: string;
  readonly accessibilityLabel: string;
  readonly onPress: () => void;
}

/** The Streak under the card's rule and the Best Streak's tile. */
export interface ProfileCardStreak {
  readonly days: number;
  /** «днів поспіль», declined by the days. */
  readonly words: string;
  readonly best: number;
  readonly bestWord: string;
  /** «найдовша 21 день», as VoiceOver reads the tile. */
  readonly bestLabel: string;
}

/**
 * The Profile's card (`Uphone`): an outlined card on a hard accent shadow,
 * the Mascot looking out over its top edge, with the Level's slanted label
 * and the share button, the reader's name over a slanted bar, the Level's
 * segments with the XP left, and under a rule the giant Streak and the Best
 * Streak's tile. Each part left out, as its Feature Switch or the reader
 * hides it, leaves no gap; with none of them there is no card.
 */
export function ProfileCard({
  mascot,
  level,
  share,
  reader,
  streak,
}: {
  /** The Mascot at `width`, where it is shown. */
  mascot?: ((width: number) => ReactNode) | undefined;
  level: ProfileCardLevel | undefined;
  /** Shares the Level, while there is one to share. */
  share: { readonly label: string; readonly onPress: () => void } | undefined;
  reader: ProfileCardReader | undefined;
  streak: ProfileCardStreak | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  if (level === undefined && reader === undefined && streak === undefined) return null;
  const above = level !== undefined || reader !== undefined;
  return (
    <View style={styles.place}>
      {mascot !== undefined && (
        <View style={styles.mascot} pointerEvents="none">
          {mascot(profileCard.mascot.width)}
        </View>
      )}
      <View
        testID="profile-card"
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.ink,
            boxShadow: `${String(profileCard.shadow)}px ${String(profileCard.shadow)}px 0 ${colors.accent}`,
          },
        ]}
      >
        {level !== undefined && (
          <View style={styles.head}>
            <View style={styles.chipRoom}>
              <View style={[styles.chip, { backgroundColor: colors.ink }]}>
                <Text
                  {...roleTextSize('profileLevelChip')}
                  {...voice}
                  testID="profile-level"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.45}
                  style={[typeStyle('profileLevelChip', tokens), { color: colors.background }]}
                >
                  {level.chip}
                </Text>
              </View>
            </View>
            {share !== undefined && (
              <Pressable
                testID="profile-card-share"
                accessibilityRole="button"
                accessibilityLabel={share.label}
                {...voice}
                onPress={share.onPress}
                style={({ pressed }) => [
                  styles.share,
                  { borderColor: colors.ink, opacity: pressed ? pressedFade : 1 },
                ]}
              >
                <Icon name="share" size={profileCard.share.icon} color={colors.ink} />
              </Pressable>
            )}
          </View>
        )}
        {reader !== undefined && <Reader reader={reader} first={level === undefined} />}
        {level !== undefined && (
          <>
            <View style={styles.segments}>
              <SlantedSegments testID="profile-level-bar" fraction={level.fraction} />
            </View>
            <EmphasisedText
              testID="profile-level-left"
              text={level.left.text}
              emphasis={level.left.xp}
              typeRole="profileLevelLeft"
              emphasisRole="profileLevelLeftXp"
              style={styles.left}
            />
          </>
        )}
        {streak !== undefined && (
          <View style={above && [styles.underRule, { borderTopColor: colors.line }]}>
            <Streak streak={streak} />
          </View>
        )}
      </View>
    </View>
  );
}

/** The name, each of its words whole however long, or the invitation, over the slanted bar. */
function Reader({ reader, first }: { reader: ProfileCardReader; first: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const named = reader.name !== undefined;
  const role = named ? 'profileName' : 'profileInvitation';
  return (
    <Pressable
      testID="profile-reader-name"
      accessibilityRole="button"
      accessibilityLabel={reader.accessibilityLabel}
      {...voice}
      onPress={reader.onPress}
      style={({ pressed }) => [!first && styles.reader, pressed && { opacity: pressedFade }]}
    >
      <WholeWordsText
        {...roleTextSize(role)}
        {...voice}
        testID={named ? 'profile-name' : 'profile-invitation'}
        text={reader.name ?? reader.invitation}
        typeRole={role}
        hyphenBreaks
        style={[typeStyle(role, tokens), { color: named ? colors.ink : colors.muted }]}
      />
      <View style={[styles.bar, { backgroundColor: colors.accent }]} />
    </Pressable>
  );
}

/**
 * The giant Streak, its words and the Best Streak's tile on one line. A long
 * Streak or a narrow phone takes a smaller number, so «поспіль» beside it
 * stays whole and readable; where that leaves it no room, as from two digits
 * on a narrow phone, the words go under the number.
 */
function Streak({ streak }: { streak: ProfileCardStreak }) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const { voice } = useEdition();
  const compact = useProfileCompact();
  const raised = useRaised();
  const long = streak.days >= 100;
  const stacked = (compact && streak.days >= 10) || streak.days >= 1000;
  const role =
    compact && long
      ? 'profileStreakSmall'
      : compact || long
        ? 'profileStreakMedium'
        : 'profileStreak';
  return (
    <View style={styles.streak}>
      <View style={stacked ? styles.stacked : styles.beside}>
        {/* VoiceOver reads the number and its words as one, «12 днів поспіль»; the words beside it stay silent. */}
        <Text
          testID="profile-streak"
          {...voice}
          accessibilityLabel={`${String(streak.days)} ${streak.words}`}
          {...roleTextSize(role)}
          style={[
            typeStyle(role, tokens),
            { color: colors.accent },
            // iOS draws the digits high in their tight line, up against the rule over them.
            Platform.OS === 'ios' && { transform: [{ translateY: tightLineDrop(role) }] },
          ]}
        >
          {String(streak.days)}
        </Text>
        {/* All the room between the number and the tile, whatever its words take: a room as wide as
          its words would narrow as they shrink to fit it, and they would shrink on without end. */}
        <View
          style={!stacked && styles.streakWords}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <WholeWordsText
            {...voice}
            testID="profile-streak-words"
            {...roleTextSize('profileStreakLabel')}
            text={stacked ? streak.words : streak.words.replace(' ', '\n')}
            typeRole="profileStreakLabel"
            style={[typeStyle('profileStreakLabel', tokens), { color: colors.ink }]}
          />
        </View>
      </View>
      <View
        testID="profile-best-streak"
        accessible
        accessibilityLabel={streak.bestLabel}
        {...voice}
        style={[
          styles.record,
          {
            backgroundColor: raised,
            boxShadow: `0 ${String(profileCard.record.edge)}px 0 ${colors.tileEdge}`,
          },
        ]}
      >
        <Text
          {...roleTextSize('profileRecordNumber')}
          style={[typeStyle('profileRecordNumber', tokens), { color: colors.ink }]}
        >
          {String(streak.best)}
        </Text>
        <Text
          {...roleTextSize('profileRecordLabel')}
          // On the dark Theme's raised tile the muted ink is too faint for words this small.
          style={[
            typeStyle('profileRecordLabel', tokens),
            { color: colorScheme === 'light' ? colors.muted : colors.ink },
          ]}
        >
          {streak.bestWord}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { paddingRight: profileCard.shadow, paddingBottom: profileCard.shadow },
  mascot: {
    position: 'absolute',
    top: profileCard.mascot.top,
    right: profileCard.mascot.right,
  },
  card: {
    marginTop: profileCard.top,
    padding: profileCard.padding,
    borderWidth: profileCard.border,
    borderRadius: profileCard.radius,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: profileCard.headGap,
    minHeight: profileCard.share.height,
  },
  chipRoom: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  chip: {
    maxWidth: '100%',
    marginLeft: profileCard.chip.inset,
    paddingHorizontal: profileCard.chip.paddingX,
    paddingVertical: profileCard.chip.paddingY,
    transform: [{ skewX: profileCard.chip.skew }],
  },
  share: {
    width: profileCard.share.width,
    height: profileCard.share.height,
    borderWidth: profileCard.border,
    borderRadius: profileCard.share.radius,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ skewX: profileCard.share.skew }],
  },
  reader: { paddingTop: profileCard.nameTop },
  bar: {
    width: profileCard.bar.width,
    maxWidth: '100%',
    height: profileCard.bar.height,
    marginTop: profileCard.bar.top,
    marginLeft: profileCard.bar.inset,
    transform: [{ skewX: profileScreen.barSkew }],
  },
  segments: {
    paddingTop: profileCard.segments.top,
    paddingHorizontal: profileCard.segments.inset,
  },
  left: { marginTop: profileCard.leftTop },
  underRule: {
    marginTop: profileCard.streakTop,
    paddingTop: profileCard.streakTop,
    borderTopWidth: profileScreen.rule,
  },
  streak: { flexDirection: 'row', alignItems: 'center', gap: profileCard.streakGap },
  beside: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: profileCard.streakGap },
  stacked: { flex: 1, gap: profileCard.stackedGap },
  streakWords: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  record: {
    flexShrink: 0,
    alignItems: 'center',
    gap: profileCard.record.gap,
    paddingHorizontal: profileCard.record.padX,
    paddingVertical: profileCard.record.padY,
    borderRadius: profileCard.record.radius,
  },
});
