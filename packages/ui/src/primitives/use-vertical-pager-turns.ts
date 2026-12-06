'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- shared values change through `.value`; this module is off the compiler, as `VerticalPager.tsx` is in eslint.config.js */

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type Ref,
} from 'react';
import { useAnimatedReaction, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useCloseUndoToast } from './UndoToast';
import type { TurnMotion } from './VerticalPagerMotion';
import type { VerticalPagerHandle } from './VerticalPagerContext';
import type { PagerPlace } from './use-vertical-pager-place';

/** How a `VerticalPager` turns its pages, and tells its owner of the turns. */
export interface PagerTurns {
  /** A turn heads for `target`: the owner hears of it at once and once the screen rests. */
  readonly turn: (target: number) => void;
  /** Moves to the page at `target` in `motion`. */
  readonly turnTo: (target: number) => void;
  /** `turnTo` through one lasting function, so a turn re-renders no page that reads it. */
  readonly turnToLasting: (target: number) => void;
}

/**
 * Turns a `VerticalPager`'s pages from a swipe, from code and from its pages,
 * and tells `onIndexSettled` of each turn once the screen comes to rest.
 */
export function useVerticalPagerTurns<Item>({
  place,
  items,
  motion,
  onIndexChange,
  onIndexSettled,
  ref,
}: {
  readonly place: PagerPlace<Item>;
  readonly items: readonly Item[];
  readonly motion: TurnMotion;
  readonly onIndexChange: ((index: number) => void) | undefined;
  readonly onIndexSettled: ((index: number) => void) | undefined;
  readonly ref: Ref<VerticalPagerHandle> | undefined;
}): PagerTurns {
  const closeUndoToast = useCloseUndoToast();
  const { index, setIndex, setNearest, rested, setRested, position, turnedTo, settled, lastPage } =
    place;
  /**
   * The turns `onIndexSettled` has yet to hear of. They are told once the screen
   * rests, in order: what a turn sets off (the Seen, XP, History, the next card,
   * media ahead) never runs in the page's motion (27.11 pass).
   */
  const untold = useRef<number[]>([]);
  const tell = useCallback(() => {
    const turns = untold.current;
    untold.current = [];
    for (const target of turns) onIndexSettled?.(target);
  }, [onIndexSettled]);
  const cameToRest = useCallback(
    (rest: number) => {
      setRested(rest);
      tell();
    },
    [setRested, tell],
  );
  // A pager that leaves mid-motion still tells the turns it took.
  const latestTell = useRef(tell);
  useEffect(() => {
    latestTell.current = tell;
  }, [tell]);
  useEffect(
    () => () => {
      latestTell.current();
    },
    [],
  );

  // On a whole page the screen shows that page alone: the others are off it,
  // or invisible with Reduce Motion.
  useAnimatedReaction(
    () => (Number.isInteger(position.value) ? position.value : undefined),
    (rest, previous) => {
      if (rest === undefined || rest === previous) return;
      settled.value = rest;
      scheduleOnRN(cameToRest, rest);
    },
  );

  /**
   * The page the pager stands on and the one at rest, as the last turn or
   * jump left them: an owner that calls twice before the pager re-renders,
   * such as the Feed showing the reader's card and then the card a landing
   * puts there, is never told the page it left is the one on screen.
   */
  const latest = useRef({ index, rested });
  useLayoutEffect(() => {
    latest.current = { index, rested };
  }, [index, rested]);

  const turn = useCallback(
    (target: number) => {
      latest.current = { ...latest.current, index: target };
      setIndex(target);
      onIndexChange?.(target);
      // The undo toast of a side swipe goes once the reader moves on to another card.
      closeUndoToast();
      untold.current.push(target);
    },
    [setIndex, onIndexChange, closeUndoToast],
  );

  const turnTo = useCallback(
    (target: number) => {
      const clamped = Math.min(Math.max(target, 0), lastPage);
      if (clamped === latest.current.index) return;
      turnedTo.value = clamped;
      turn(clamped);
      position.value = withTiming(clamped, motion);
    },
    [lastPage, motion, position, turn, turnedTo],
  );

  const showPage = useCallback(
    (target: number) => {
      const clamped = Math.min(Math.max(target, 0), lastPage);
      if (clamped === latest.current.index) return;
      // While a turn moves, its owner hasn't heard of it yet and still holds
      // the page the screen leaves: that page is never shown back.
      if (
        untold.current.length > 0 &&
        (clamped === latest.current.rested || untold.current.includes(clamped))
      )
        return;
      // The turns before the jump are told before it.
      tell();
      turnedTo.value = clamped;
      // A jump has no motion: the page it shows is at rest at once, and no
      // page between is drawn on its way.
      latest.current = { index: clamped, rested: clamped };
      setIndex(clamped);
      setNearest(clamped);
      setRested(clamped);
      position.value = clamped;
    },
    [lastPage, position, setIndex, setNearest, setRested, tell, turnedTo],
  );

  useImperativeHandle(ref, () => ({ turnTo, showPage }));

  // The pages turn back to themselves through one lasting function, so a turn
  // re-renders no page that reads it.
  const latestTurnTo = useRef(turnTo);
  useEffect(() => {
    latestTurnTo.current = turnTo;
  }, [turnTo]);
  const turnToLasting = useCallback((target: number) => {
    latestTurnTo.current(target);
  }, []);

  // The current page and those after it left, and the owner showed none
  // in its place: the last page left is shown, rather than none.
  useEffect(() => {
    if (items.length > 0 && index >= items.length) showPage(items.length - 1);
  }, [index, items.length, showPage]);

  return { turn, turnTo, turnToLasting };
}
