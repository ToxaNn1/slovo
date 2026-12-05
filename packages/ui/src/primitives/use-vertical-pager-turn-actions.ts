'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- shared values change through `.value`; this module is off the compiler, as `VerticalPager.tsx` is in eslint.config.js */

import { useMemo } from 'react';
import { withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { TurnActions } from './FeedPage';
import type { TurnMotion } from './VerticalPagerMotion';
import type { PagerPlace } from './use-vertical-pager-place';
import type { PagerTurns } from './use-vertical-pager-turns';

/** What the current page offers to turn the pager on from it. */
export interface PagerTurnActions {
  /** The VoiceOver actions that turn to the next and the previous page. */
  readonly turnActions: TurnActions | undefined;
  /** Turns to the next page, when there is one. */
  readonly turnToNext: (() => void) | undefined;
  /** Turns to the next page from the UI thread, when there is one. */
  readonly turnToNextOnUI: (() => void) | undefined;
}

/**
 * The current page's ways to turn the pager. The current page's cards read
 * them, so they change only with the current page, not each time a swipe
 * passes a page or the pager's owner re-renders.
 */
export function useVerticalPagerTurnActions<Item>({
  place,
  turns,
  itemCount,
  motion,
  turnActionLabels,
}: {
  readonly place: PagerPlace<Item>;
  readonly turns: PagerTurns;
  readonly itemCount: number;
  readonly motion: TurnMotion;
  readonly turnActionLabels: { readonly next: string; readonly previous: string } | undefined;
}): PagerTurnActions {
  const { index, position, turnedTo } = place;
  const { turn, turnTo } = turns;
  const turnActions = useMemo((): TurnActions | undefined => {
    const actions = [
      ...(turnActionLabels !== undefined && index < itemCount - 1
        ? [{ name: 'next', label: turnActionLabels.next }]
        : []),
      ...(turnActionLabels !== undefined && index > 0
        ? [{ name: 'previous', label: turnActionLabels.previous }]
        : []),
    ];
    if (actions.length === 0) return undefined;
    return {
      accessibilityActions: actions,
      onAccessibilityAction({ nativeEvent }) {
        if (nativeEvent.actionName === 'next') turnTo(index + 1);
        else if (nativeEvent.actionName === 'previous') turnTo(index - 1);
      },
    };
  }, [index, itemCount, turnActionLabels, turnTo]);
  const turnToNext = useMemo(
    () =>
      index < itemCount - 1
        ? () => {
            turnTo(index + 1);
          }
        : undefined,
    [index, itemCount, turnTo],
  );
  const turnToNextOnUI = useMemo(() => {
    if (index >= itemCount - 1) return undefined;
    const target = index + 1;
    return () => {
      'worklet';
      if (turnedTo.value === target) return;
      turnedTo.value = target;
      position.value = withTiming(target, motion);
      scheduleOnRN(turn, target);
    };
  }, [index, itemCount, motion, position, turn, turnedTo]);
  return { turnActions, turnToNext, turnToNextOnUI };
}
