import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useCalmLook } from '../entries/calm-look';
import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { minTouchTarget, statsPill, typeStyle, wedges, roleTextSize, withAlpha } from '../tokens';
import { useDeepAccent, useTokens } from '../providers/TokensProvider';
import { DigitText } from '../primitives/DigitText';

/**
 * The Stats pill in the Feed's and the Dashboard's header, cut on a slant
 * (owner, 28.12): the flame and the Streak on the left, on the deep accent, or
 * on the sunken ground while the Streak is 0. A tap opens the stats sheet.
 * VoiceOver reads it whole as a button, such as «Серія: 12 днів». With a
 * `goal` its Words Seen, «3/10», stand on the right on the ink, over a slanted
 * bar that fills with them, its unfilled part drawn too, so the first Words
 * read as a bar begun and not as a scrap of red (owner, 29.12); once met that part is the deep accent too, with a
 * check and the goal alone, and VoiceOver reads its `label` after the Streak
 * (ADR 0244). While the reader hides the Streak, the left part keeps the flame
 * alone, so the stats sheet stays reachable, and VoiceOver reads «Статистика».
 * Over a Feed Background both parts stand on no ground, in the ink.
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
  const { colors } = useTokens();
  const { strings, voice, count } = useEdition();
  const deep = useDeepAccent();
  // A hidden Streak of 0 is not told by the colour either.
  const none = streak === 0 && !hideStreak;
  const calm = useCalmLook();
  const left = calm
    ? { ground: undefined, text: none ? colors.muted : colors.ink }
    : none
      ? { ground: colors.surfaceSunken, text: colors.muted }
      : deep;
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
      // The pill takes taps a little beyond its edge, to the 44 pt touch target.
      hitSlop={(minTouchTarget - statsPill.height) / 2}
      style={({ pressed }) => [styles.pill, calm && styles.calm, { opacity: pressed ? 0.85 : 1 }]}
    >
      <View
        style={[
          styles.part,
          goal !== undefined ? styles.streakCut : hideStreak ? styles.flameAlone : styles.streak,
        ]}
      >
        {left.ground !== undefined && (
          <View
            testID="stats-pill-streak-ground"
            style={[
              styles.ground,
              goal !== undefined && styles.streakGroundCut,
              { backgroundColor: left.ground },
            ]}
          />
        )}
        <Wedge points={wedges.streak} color={left.text} {...statsPill.mark} />
        {!hideStreak && <PillText color={left.text}>{String(streak)}</PillText>}
      </View>
      {goal !== undefined && <GoalPart goal={goal} />}
    </Pressable>
  );
}

/** The goal's part of the pill, right of the cut. */
function GoalPart({ goal: { seen, goal, met } }: { goal: StatsPillGoal }) {
  const { colors } = useTokens();
  const deep = useDeepAccent();
  const calm = useCalmLook();
  const { ground, text } = calm
    ? { ground: undefined, text: colors.ink }
    : met
      ? deep
      : { ground: colors.ink, text: colors.background };
  const filled = goal > 0 ? Math.min(seen / goal, 1) * 100 : 0;
  return (
    <View style={[styles.part, styles.goalCut]}>
      {ground !== undefined && (
        <View
          testID="stats-pill-goal-ground"
          style={[styles.ground, styles.goalGroundCut, { backgroundColor: ground }]}
        />
      )}
      {!met && (
        <View style={[styles.track, { backgroundColor: withAlpha(text, progress.rest) }]}>
          <View
            testID="stats-pill-progress"
            style={[
              styles.fill,
              seen > 0 && styles.started,
              { backgroundColor: colors.accent, width: `${String(filled)}%` as const },
            ]}
          />
        </View>
      )}
      {met && (
        <Wedge testID="stats-pill-met" points={wedges.check} color={text} {...statsPill.check} />
      )}
      <PillText testID="stats-pill-goal" color={text}>
        {met ? String(goal) : `${String(seen)}/${String(goal)}`}
      </PillText>
    </View>
  );
}

/** A number of the pill. */
function PillText({
  color,
  testID,
  children,
}: {
  color: string;
  testID?: string;
  children: ReactNode;
}) {
  const tokens = useTokens();
  return (
    <DigitText
      {...roleTextSize('streak')}
      testID={testID}
      numberOfLines={1}
      style={[typeStyle('streak', tokens), { color }]}
    >
      {children}
    </DigitText>
  );
}

/** The goal the Stats pill shows beside the Streak: its Words Seen, its Words and whether it is met. */
export interface StatsPillGoal {
  readonly seen: number;
  readonly goal: number;
  readonly met: boolean;
  /** What VoiceOver reads for it, e.g. «Сьогодні: 3 з 10 слів». */
  readonly label: string;
}

const { cut, progress } = statsPill;

const styles = StyleSheet.create({
  pill: {
    height: statsPill.height,
    borderRadius: statsPill.radius,
    overflow: 'hidden',
    flexDirection: 'row',
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  // Its last number, not its edge, ends in line with the card's text.
  calm: { marginRight: -statsPill.goal.right },
  part: { flexDirection: 'row', alignItems: 'center', gap: statsPill.gap },
  streak: { paddingLeft: statsPill.streak.left, paddingRight: statsPill.streak.right },
  streakCut: { paddingLeft: statsPill.streak.left, paddingRight: statsPill.streak.cut },
  flameAlone: { paddingHorizontal: statsPill.streak.left },
  // The parts overlap by the lean, less the gap between them.
  goalCut: {
    paddingLeft: statsPill.goal.cut,
    paddingRight: statsPill.goal.right,
    marginLeft: cut.gap - cut.lean,
  },
  ground: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden' },
  // A leaning ground runs past the pill's end, which cuts it straight.
  streakGroundCut: { left: -cut.lean, right: cut.lean / 2, transform: [{ skewX: cut.skew }] },
  goalGroundCut: { left: cut.lean / 2, right: -cut.lean, transform: [{ skewX: cut.skew }] },
  track: {
    position: 'absolute',
    left: statsPill.goal.cut,
    right: statsPill.goal.right,
    bottom: progress.bottom,
    height: progress.height,
    transform: [{ skewX: cut.skew }],
  },
  fill: { height: '100%' },
  started: { minWidth: progress.least },
});
