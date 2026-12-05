'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useCallback, useMemo, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';

import {
  FeedPage,
  type FeedPageState,
  type PageMotion,
  type PagePhase,
  type TurnActions,
} from './FeedPage';
import { OverCardToasts } from './UndoToast';
import { PageIndexContext, type PagerContextValue } from './VerticalPagerContext';

/** One page of a `VerticalPager`, moved or faded by the pager's position. */
export function VerticalPagerPage({
  came,
  index,
  phase,
  turnActions,
  turnToNext,
  turnToNextOnUI,
  pager,
  height,
  crossFade,
  children,
}: {
  came: FeedPageState['came'];
  index: number;
  phase: PagePhase;
  turnActions: TurnActions | undefined;
  turnToNext: (() => void) | undefined;
  turnToNextOnUI: (() => void) | undefined;
  pager: PagerContextValue;
  height: number;
  /** Reduce Motion: the page stays in place and fades in and out instead of moving. */
  crossFade: boolean;
  children: ReactNode;
}) {
  const { position, turnedTo, settled, turnTo } = pager;
  const current = phase === 'current';
  const style = useAnimatedStyle(() =>
    crossFade
      ? { opacity: Math.max(1 - Math.abs(index - position.value), 0), transform: [] }
      : { opacity: 1, transform: [{ translateY: (index - position.value) * height }] },
  );
  const inView = useDerivedValue(() => Math.abs(position.value - index) < 1);
  const towards = useDerivedValue((): PageMotion['towards']['value'] => {
    if (settled.value === index) return 'settled';
    return turnedTo.value === index ? 'heading' : 'away';
  });
  const motion = useMemo((): PageMotion => ({ inView, towards }), [inView, towards]);
  const turnBackHere = useCallback(() => {
    turnTo(index);
  }, [turnTo, index]);
  const page = useMemo(
    () => ({
      phase,
      came,
      inPager: true,
      turnActions,
      turnToNext,
      turnToNextOnUI,
      turnBackHere,
      motion,
    }),
    [phase, came, turnActions, turnToNext, turnToNextOnUI, turnBackHere, motion],
  );
  return (
    // Only the current page is there for VoiceOver and touches; its neighbours
    // wait off screen, or invisible under it with Reduce Motion.
    <Animated.View
      accessibilityElementsHidden={!current}
      importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
      pointerEvents={current ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { height }, style]}
    >
      <PageIndexContext value={index}>
        <FeedPage page={page}>
          {/* A toast a card on the page raises spans the card. */}
          <OverCardToasts>{children}</OverCardToasts>
        </FeedPage>
      </PageIndexContext>
    </Animated.View>
  );
}
