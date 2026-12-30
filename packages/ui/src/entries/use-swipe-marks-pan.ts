'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { useMemo } from 'react';
import { usePanGesture, type PanGestureConfig } from 'react-native-gesture-handler';
import { withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { FeedPageState } from '../primitives/FeedPage';
import { swipeMarkLayout } from '../tokens';
import type { SwipeMarksCard } from './use-swipe-marks-card';
import type { SwipeMarksMarking } from './use-swipe-marks-marking';
import { BACK, FADE, flyFrom, MARK_VELOCITY } from './SwipeMarksMotion';

/** What the card's side swipe needs. */
export interface SwipeMarksPanInput {
  /** Concealed under Self-check, the card takes no side swipe. */
  readonly concealed: boolean;
  readonly reduceMotion: boolean;
  readonly turnToNextOnUI: FeedPageState['turnToNextOnUI'];
  readonly card: SwipeMarksCard;
  readonly marking: Pick<SwipeMarksMarking, 'release' | 'showToastAfterTurn'>;
  /** The longest a marked card flies off for, in milliseconds; the Feed's when left out. */
  readonly longestFly?: number;
  /** The mark whose release springs the card back rather than flying it off. */
  readonly springsBack?: KnowledgeMark | undefined;
}

/**
 * The card's side swipe: the card follows the finger, and a release past the
 * threshold or a fling the way the card goes sets the mark, flying the card
 * off when the pager has a next page; anything less springs it back.
 */
export function useSwipeMarksPan({
  concealed,
  reduceMotion,
  turnToNextOnUI,
  card,
  marking,
  longestFly,
  springsBack,
}: SwipeMarksPanInput) {
  const { offset, drag, markDistance, flying } = card;
  const { release, showToastAfterTurn } = marking;

  // Writes go through `set`, the same setter as `.value =`, which the React
  // hooks lint takes for a write to a hook argument.
  // Gesture Handler asks for a memoised config: a config built outside the
  // hook's call is not workletized for us, so each callback says so.
  const panConfig = useMemo(
    (): PanGestureConfig => ({
      enabled: !concealed,
      activeOffsetX: [-8, 8],
      failOffsetY: [-8, 8],
      onUpdate: ({ translationX }) => {
        'worklet';
        if (flying.value) return;
        drag.set(translationX);
        if (!reduceMotion) offset.set(translationX);
      },
      onDeactivate: ({ translationX, velocityX }) => {
        'worklet';
        if (flying.value) return;
        // A fling counts only the way the card goes: a flick back towards the middle cancels.
        const to =
          translationX >= markDistance.value || (translationX > 0 && velocityX >= MARK_VELOCITY)
            ? 'known'
            : translationX <= -markDistance.value ||
                (translationX < 0 && velocityX <= -MARK_VELOCITY)
              ? 'unknown'
              : undefined;
        // A swipe past the threshold flies the card off when the pager has a next page and motion is on.
        const flew =
          to !== undefined && to !== springsBack && !reduceMotion && turnToNextOnUI !== undefined;
        if (to !== undefined) scheduleOnRN(release, to, flew);
        if (flew) {
          flying.set(true);
          // The next Entry comes in under the card as it flies, in the same frame,
          // rather than after the fly and a busy JS thread (board XSwipe).
          turnToNextOnUI();
          const side = to === 'known' ? 1 : -1;
          offset.set(
            withTiming(
              side * swipeMarkLayout.offScreen,
              flyFrom(
                swipeMarkLayout.offScreen - side * translationX,
                Math.max(0, side * velocityX),
                longestFly,
              ),
              () => {
                scheduleOnRN(showToastAfterTurn);
              },
            ),
          );
          return;
        }
        drag.set(withTiming(0, FADE));
        // The card goes home from the speed it was let go at, with no stop first.
        offset.set(withSpring(0, { ...BACK, velocity: velocityX }));
      },
      testID: 'entry-card-side-swipe',
    }),
    [
      concealed,
      drag,
      flying,
      longestFly,
      markDistance,
      offset,
      reduceMotion,
      release,
      showToastAfterTurn,
      springsBack,
      turnToNextOnUI,
    ],
  );
  return usePanGesture(panConfig);
}
