import { Pressable, StyleSheet } from 'react-native';

import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { minTouchTarget, streakPill, typeStyle, wedges, roleTextSize } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { DigitText } from '../primitives/DigitText';

/**
 * The Streak pill in the Feed's header, from the design: a red mark and the
 * Streak on an ink pill. A tap opens the stats sheet. VoiceOver reads it
 * whole as a button, such as «Статистика: серія 12 днів». While the reader
 * hides the Streak, the pill keeps the mark alone, so the stats sheet stays
 * reachable, and VoiceOver reads «Статистика». With a `goal` the pill also
 * shows the Words Seen of it beside the Streak, «3/10», in the accent once
 * met, and VoiceOver reads its `label` after the Streak (ADR 0244). The pill
 * keeps its height, so the card under the header keeps its size.
 */
export function StatsPill({
  streak,
  hideStreak = false,
  goal,
  onPress,
}: {
  streak: number;
  hideStreak?: boolean;
  goal?: StatsPillGoal | undefined;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count } = useEdition();
  return (
    <Pressable
      testID="stats-pill"
      accessibilityRole="button"
      accessibilityLabel={[
        hideStreak ? strings.stats.pillLabelWithoutStreak : count(strings.stats.pillLabel, streak),
        ...(goal === undefined ? [] : [goal.label]),
      ].join('. ')}
      {...voice}
      onPress={onPress}
      // The 32 pt pill takes taps a little beyond its edge, to the 44 pt touch target.
      hitSlop={(minTouchTarget - streakPill.height) / 2}
      style={({ pressed }) => [
        styles.pill,
        // The mark alone is padded evenly.
        hideStreak && goal === undefined && { paddingRight: streakPill.padding.left },
        { backgroundColor: colors.ink },
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Wedge
        points={wedges.streak}
        color={colors.accent}
        width={streakPill.mark.width}
        height={streakPill.mark.height}
      />
      {!hideStreak && (
        <DigitText
          {...roleTextSize('streak')}
          style={[typeStyle('streak', tokens), { color: colors.background }]}
        >
          {streak}
        </DigitText>
      )}
      {goal !== undefined && (
        <DigitText
          {...roleTextSize('streak')}
          testID="stats-pill-goal"
          style={[
            typeStyle('streak', tokens),
            { color: goal.met ? colors.accent : colors.background },
            !goal.met && styles.goalOpen,
          ]}
        >
          {`${String(goal.seen)}/${String(goal.goal)}`}
        </DigitText>
      )}
    </Pressable>
  );
}

/** The goal the Stats pill shows beside the Streak: its Words Seen, its Words and whether it is met. */
export interface StatsPillGoal {
  readonly seen: number;
  readonly goal: number;
  readonly met: boolean;
  /** What VoiceOver reads for it, e.g. «Ціль дня: 3 з 10 нових слів». */
  readonly label: string;
}

const styles = StyleSheet.create({
  // A goal still open is drawn a little softer than the Streak beside it.
  goalOpen: { opacity: 0.7 },
  pill: {
    height: streakPill.height,
    borderRadius: streakPill.radius,
    paddingLeft: streakPill.padding.left,
    paddingRight: streakPill.padding.right,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: streakPill.gap,
  },
});
