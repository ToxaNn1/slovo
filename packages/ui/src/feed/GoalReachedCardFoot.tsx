'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  flameIcon,
  goalReachedCard as card,
  tightLineDrop,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useFeedPage } from '../primitives/FeedPage';
import { DigitText } from '../primitives/DigitText';
import { useMascotEntrance, useRise } from './use-goal-reached-entrance';

const { enter } = card;

/**
 * The card's foot: the celebrating Mascot `mascot` draws at the width it is
 * given, the Streak (none while the reader doesn't see it or it is 0), and
 * the button that turns to the next card as a swipe would.
 */
export function GoalReachedCardFoot({
  streak,
  mascot,
  clock,
  onLayout,
}: {
  streak: number | undefined;
  mascot: (width: number) => ReactNode;
  clock: SharedValue<number>;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { strings, count } = useEdition();
  const mascotShown = useMascotShown();
  const tokens = useTokens();
  const { streak: streakLabel } = strings.feedNotices.goalReached;
  const { inPager } = useFeedPage();
  const mascotStyle = useMascotEntrance(clock);
  const streakStyle = useRise(clock, enter.cascade.streak);
  const buttonStyle = useRise(clock, enter.cascade.button);
  return (
    <View testID="goal-reached-foot" onLayout={onLayout}>
      <View style={styles.foot}>
        <Animated.View testID="goal-reached-mascot" style={mascotStyle}>
          {mascotShown && mascot(card.mascot)}
        </Animated.View>
        {streak !== undefined && streak > 0 && (
          <Animated.View testID="goal-reached-streak" style={[styles.streak, streakStyle]}>
            <View style={styles.streakNumber}>
              <Svg
                width={card.flame.width}
                height={card.flame.height}
                viewBox={`0 0 ${String(flameIcon.width)} ${String(flameIcon.height)}`}
                accessible={false}
              >
                <Path d={flameIcon.path} fill={tokens.colors.onAccent} />
              </Svg>
              <DigitText
                {...roleTextSize('goalReachedStreak')}
                style={[typeStyle('goalReachedStreak', tokens), { color: tokens.colors.onAccent }]}
              >
                {streak}
              </DigitText>
            </View>
            <Text
              {...roleTextSize('goalReachedCaption')}
              style={[
                typeStyle('goalReachedCaption', tokens),
                styles.right,
                { color: tokens.colors.onAccent },
              ]}
            >
              {count(streakLabel, streak)}
            </Text>
          </Animated.View>
        )}
      </View>
      {/* Without the Feed's pager there is no next card to turn to, so no button. */}
      {inPager ? <NextButton style={buttonStyle} /> : null}
    </View>
  );
}

/** The button that turns to the next card, rising into place with `style`. */
function NextButton({ style }: { style: ReturnType<typeof useRise> }) {
  const { strings } = useEdition();
  const tokens = useTokens();
  const { background: cream, ink } = useSchemeColors('light');
  const { next } = strings.feedNotices.goalReached;
  const { turnToNext } = useFeedPage();
  return (
    <Animated.View testID="goal-reached-button" style={[styles.buttonPlace, style]}>
      <Pressable
        testID="goal-reached-next"
        accessibilityRole="button"
        accessibilityLabel={next}
        onPress={() => turnToNext?.()}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: ink,
            boxShadow: [
              {
                offsetX: 0,
                offsetY: pressed ? 1 : card.button.shadow,
                blurRadius: 0,
                color: card.button.shadowColor,
              },
            ],
            transform: [{ translateY: pressed ? card.button.shadow - 1 : 0 }],
          },
        ]}
      >
        <Text
          {...roleTextSize('goalReachedButton')}
          style={[typeStyle('goalReachedButton', tokens), labelLevel, { color: cream }]}
        >
          {next}
        </Text>
        <Svg
          width={card.button.arrow.width}
          height={card.button.arrow.height}
          viewBox="0 0 14 18"
          accessible={false}
        >
          <Polygon points="7,0 14,7 10,7 10,18 4,18 4,7 0,7" fill={cream} />
        </Svg>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Moves the button's tight label line down on iOS to where the board's CSS
 * draws it, so its capitals sit level with the arrow beside them.
 */
const labelLevel =
  Platform.OS === 'ios' ? { transform: [{ translateY: tightLineDrop('goalReachedButton') }] } : {};

const styles = StyleSheet.create({
  foot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: card.footGap,
  },
  streak: { alignItems: 'flex-end', gap: card.streakGap, marginBottom: card.streakGap },
  streakNumber: { flexDirection: 'row', alignItems: 'center', gap: card.flame.gap },
  right: { textAlign: 'right' },
  buttonPlace: { marginTop: card.buttonGap },
  button: {
    height: card.button.height,
    borderRadius: card.button.radius,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: card.button.gap,
  },
});
