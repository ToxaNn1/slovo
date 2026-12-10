'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- shared values change through `.value`; this module is off the compiler, as `VerticalPager.tsx` is in eslint.config.js */

import { useMemo } from 'react';
import {
  usePanGesture,
  type PanGesture,
  type PanGestureConfig,
} from 'react-native-gesture-handler';
import { useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useHaptics } from '../providers/HapticsProvider';
import { pageTurn } from '../tokens';
import { CROSS_FADE, SETTLE } from './VerticalPagerMotion';
import type { PageScroll } from './VerticalPagerContext';
import type { PagerPlace } from './use-vertical-pager-place';

/** How much of a drag past the first or last page still moves it. */
const EDGE_RESISTANCE = 0.3;

/** What a drag does: nothing decided yet, turn the page, or scroll the page's content. */
const DRAG = { undecided: 0, page: 1, scroll: 2 } as const;

/** How close to an end of its scroll, in points, a page counts as at that end. */
const SCROLL_EDGE = 1;

/**
 * How far, in points, a drag that was to scroll the page goes with no scroll
 * coming of it before it turns the page instead: a page measured taller than
 * its view whose content does not move (QA 10.12, the Word of the Day's card).
 */
const STALLED_SCROLL = 48;

/** The pager's swipe, and what it shares with the pages' scroll views. */
export interface PagerSwipe {
  readonly pan: PanGesture;
  /** Each drawn page's scroll, by page index; a page without a scroll view has none. */
  readonly scrolls: SharedValue<Record<number, PageScroll>>;
  /** Whether a drag is turning the page now, so the page's content holds still. */
  readonly turning: SharedValue<boolean>;
  /** The height of a page, which the swipe measures its drag against. */
  readonly pageHeight: SharedValue<number>;
  /** Whether a page's content scrolled since the drag started. */
  readonly scrolled: SharedValue<boolean>;
}

/**
 * The swipe that turns a `VerticalPager`'s pages: it follows the finger, turns
 * a page only from the end of the page's scroll, and settles on a page on release.
 */
export function useVerticalPagerSwipe<Item>({
  place,
  turn,
  reduceMotion,
  testID,
}: {
  readonly place: PagerPlace<Item>;
  readonly turn: (target: number) => void;
  readonly reduceMotion: boolean;
  readonly testID: string | undefined;
}): PagerSwipe {
  const haptics = useHaptics();
  const { position, turnedTo, lastIndex } = place;
  const pageHeight = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const drag = useSharedValue<number>(DRAG.undecided);
  /** The drag's translation when it started to turn the page. */
  const turnFrom = useSharedValue(0);
  const scrolls = useSharedValue<Record<number, PageScroll>>({});
  const turning = useSharedValue(false);
  const scrolled = useSharedValue(false);

  // Gesture Handler asks for a memoised config: a new one on each render
  // sends the gesture's worklets to the UI thread again. A config built
  // outside the hook's call is not workletized for us, so each callback says so.
  const panConfig = useMemo((): PanGestureConfig => {
    /** A swipe turned the page: the page turns, with the light tick of a selection. */
    function swipeTo(target: number) {
      haptics.selection();
      turn(target);
    }

    return {
      activeOffsetY: [-12, 12],
      failOffsetX: [-24, 24],
      onActivate: () => {
        'worklet';
        dragStart.value = position.value;
        drag.value = DRAG.undecided;
        scrolled.value = false;
      },
      onUpdate: ({ translationY }) => {
        'worklet';
        if (pageHeight.value === 0) return;
        if (drag.value === DRAG.undecided) {
          // The page turns only from the end of its scroll in the swipe's direction.
          const scroll = scrolls.value[turnedTo.value] ?? { y: 0, max: 0 };
          const atEnd =
            translationY < 0 ? scroll.y >= scroll.max - SCROLL_EDGE : scroll.y <= SCROLL_EDGE;
          drag.value = atEnd ? DRAG.page : DRAG.scroll;
          turnFrom.value = translationY;
          turning.value = atEnd;
        } else if (
          drag.value === DRAG.scroll &&
          !scrolled.value &&
          Math.abs(translationY - turnFrom.value) >= STALLED_SCROLL
        ) {
          // The content did not move: the page's scroll was measured past what it can scroll.
          drag.value = DRAG.page;
          turnFrom.value = translationY;
          turning.value = true;
        }
        if (drag.value !== DRAG.page) return;
        const dragged = dragStart.value - (translationY - turnFrom.value) / pageHeight.value;
        const clamped = Math.min(Math.max(dragged, 0), lastIndex.value);
        position.value = clamped + (dragged - clamped) * EDGE_RESISTANCE;
      },
      onDeactivate: ({ translationY, velocityY }) => {
        'worklet';
        if (drag.value !== DRAG.page) return;
        // A swipe during the last one's motion turns on from the page that one went to.
        const start = turnedTo.value;
        const turned = translationY - turnFrom.value;
        const share = pageHeight.value === 0 ? 0 : turned / pageHeight.value;
        let target = start;
        if (velocityY < -pageTurn.velocity || share < -pageTurn.distance) target = start + 1;
        else if (velocityY > pageTurn.velocity || share > pageTurn.distance) target = start - 1;
        target = Math.min(Math.max(target, 0), lastIndex.value);
        if (target !== start) {
          turnedTo.value = target;
          scheduleOnRN(swipeTo, target);
        }
        position.value = reduceMotion
          ? withTiming(target, CROSS_FADE)
          : // The spring's speed is the finger's, in pages per second.
            withSpring(target, { ...SETTLE, velocity: -velocityY / pageHeight.value });
      },
      onFinalize: () => {
        'worklet';
        turning.value = false;
      },
      // How a component test finds the swipe; Gesture Handler reads it in Jest only.
      testID: testID === undefined ? undefined : `${testID}-swipe`,
    };
  }, [
    drag,
    dragStart,
    haptics,
    lastIndex,
    pageHeight,
    position,
    reduceMotion,
    scrolled,
    scrolls,
    testID,
    turn,
    turnFrom,
    turnedTo,
    turning,
  ]);
  const pan = usePanGesture(panConfig);
  return { pan, scrolls, turning, pageHeight, scrolled };
}
