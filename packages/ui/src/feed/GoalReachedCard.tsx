'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';

import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { goalReachedCard as card } from '../tokens';
import { HalftoneGround } from '../primitives/HalftoneGround';
import { GoalReachedCardFoot } from './GoalReachedCardFoot';
import { GoalReachedCardHead } from './GoalReachedCardHead';
import { GoalReachedCardShards } from './GoalReachedCardShards';
import { useBandEntrance, useEntranceClock, useFrameEntrance } from './use-goal-reached-entrance';
import { useGoalReachedFit } from './use-goal-reached-fit';

/**
 * «Ціль дня виконано!»: the red card of the day's Daily Goal met,
 * its plate with the goal, the first Words Seen today (no «СЬОГОДНІ ЗІБРАНО»
 * while none is left, as after History is cleared, and then the card is no
 * taller than its content, in the middle of its page), the celebrating Mascot
 * `mascot` draws at the width it is given, and the Streak, or no Streak while the reader doesn't see it or it is 0. The
 * button turns to the next card as a swipe would, and so closes the card.
 * It keeps the design's colours in both schemes, as the design draws it.
 */
export function GoalReachedCard({
  goal,
  words,
  streak,
  mascot,
}: {
  /** The Words Seen the day's Daily Goal asked for. */
  goal: number;
  /** The Lemmas of the first Words Seen today, in the order Seen. */
  words: readonly string[];
  /** The Streak, or undefined while the reader doesn't see it; a Streak of 0 shows nothing. */
  streak: number | undefined;
  /** The celebrating Mascot at `width`, or nothing while its Feature Switch is off. */
  mascot: (width: number) => ReactNode;
}) {
  const tokens = useTokens();
  const { accentEdge, background: cream } = useSchemeColors('light');
  const { size, height, box, drawn, corners, onPageLayout, onHeadLayout, onFootLayout } =
    useGoalReachedFit({ fitContent: words.length === 0 });
  const { clock, shown, still } = useEntranceClock();
  const { insideStyle, frameStyle, cutStyle } = useFrameEntrance(clock, shown, height);
  const bandStyle = useBandEntrance(clock);
  const onPhoto = useOnFeedPhoto();
  return (
    <View testID="goal-reached" style={styles.page} onLayout={onPageLayout}>
      <View testID="goal-reached-card" style={box}>
        <Animated.View testID="goal-reached-enter" style={[styles.frame, corners, frameStyle]}>
          <Animated.View style={[styles.inside, corners, insideStyle]}>
            {size !== undefined && (
              <HalftoneGround id="goal-reached" width={size.width} height={size.height} />
            )}
            <View testID="goal-reached-layout" style={[styles.layer, styles.padded, drawn]}>
              <Animated.View style={[styles.band, { backgroundColor: accentEdge }, bandStyle]} />
              <GoalReachedCardHead
                goal={goal}
                words={words}
                clock={clock}
                onLayout={onHeadLayout}
              />
              <View style={styles.fill} />
              <GoalReachedCardFoot
                streak={streak}
                mascot={mascot}
                clock={clock}
                onLayout={onFootLayout}
              />
            </View>
          </Animated.View>
          {/* Over a photo no one colour is the page's, so the card rises with a straight top there. */}
          {!onPhoto && (
            <Animated.View
              testID="goal-reached-cut"
              pointerEvents="none"
              style={[styles.cut, { height }, cutStyle]}
            >
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                accessible={false}
              >
                <Polygon points="0,0 1,0 0,1" fill={tokens.colors.background} />
              </Svg>
            </Animated.View>
          )}
        </Animated.View>
        {!still && (
          <View pointerEvents="none" style={[styles.layer, drawn]}>
            <GoalReachedCardShards clock={clock} color={cream} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  frame: { flex: 1, overflow: 'hidden' },
  inside: { flex: 1, overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  cut: { position: 'absolute', left: 0, right: 0, top: 0, transformOrigin: 'top' },
  padded: {
    paddingTop: card.padding.top,
    paddingHorizontal: card.padding.horizontal,
    paddingBottom: card.padding.bottom,
  },
  band: {
    position: 'absolute',
    left: -card.band.outside,
    right: -card.band.outside,
    bottom: -card.band.below,
    height: card.band.height,
    transformOrigin: 'left top',
  },
  fill: { flex: 1 },
});
