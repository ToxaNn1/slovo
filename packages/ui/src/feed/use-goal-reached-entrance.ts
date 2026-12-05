'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useRef } from 'react';
import {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { goalReachedCard as card, motion } from '../tokens';
import { REDUCED_FADE, bezierFn } from '../primitives/timing';
import { useFeedPage } from '../primitives/FeedPage';

/** The most Word plates the card shows before «+ ще …» takes the last place. */
export const PLATES = 3;

const { enter } = card;
const cardEase = bezierFn(enter.card.easing);
const bandEase = bezierFn(enter.band.easing);
const titleEase = bezierFn(enter.title.easing);
const wordEase = bezierFn(enter.words.easing);
const mascotEase = bezierFn(enter.mascot.easing);
const shardEase = bezierFn(enter.shards.easing);
const riseEase = bezierFn(motion.cascade.easing);

/** One shard's flight from the card's middle. */
export type ShardFlight = (typeof enter.shards.flights)[number];

/** When the last part of the entrance comes to rest, in ms from the card's mount. */
const ENTERED = Math.max(
  enter.card.delay + enter.card.duration,
  enter.band.delay + enter.band.duration,
  enter.title.delay + enter.title.duration,
  enter.words.delay + (PLATES - 1) * enter.words.stagger + enter.words.duration,
  enter.mascot.delay + enter.mascot.duration,
  enter.shards.delay +
    (enter.shards.flights.length - 1) * enter.shards.stagger +
    enter.shards.duration,
  ...Object.values(enter.cascade).map((wait) => wait + motion.cascade.duration),
);

/** How far a part of the entrance is through its motion, from 0 to 1, `clock` ms in. */
function through(clock: number, delay: number, duration: number) {
  'worklet';
  return Math.min(Math.max((clock - delay) / duration, 0), 1);
}

/**
 * The share of the card still covered from its top at its `side`, `clock` ms
 * in (`fgIn`): the cut edge runs from its left to its right and straightens
 * as it reaches past the top.
 */
function covered(clock: number, side: 'left' | 'right' = 'right') {
  'worklet';
  const { delay, duration, edge, top } = enter.card;
  const from = edge[side];
  return Math.max(from + (top - from) * cardEase(through(clock, delay, duration)), 0);
}

/**
 * The entrance's clock, in ms from its start, and how much of the card shows:
 * the clock runs once the page is on screen and the system has answered on
 * Reduce Motion. Under Reduce Motion it stands at the end, so nothing moves,
 * and the card only fades in.
 */
export function useEntranceClock(): {
  clock: SharedValue<number>;
  shown: SharedValue<number>;
  still: boolean;
} {
  const reduceMotion = useReduceMotionKnown();
  const onScreen = useFeedPage().phase !== 'waiting';
  const clock = useSharedValue(reduceMotion === true ? ENTERED : 0);
  const shown = useSharedValue(reduceMotion === true ? 0 : 1);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    if (reduceMotion === true) {
      started.current = true;
      clock.value = ENTERED;
      shown.value = 0;
      shown.value = withTiming(1, REDUCED_FADE);
    } else if (reduceMotion === false && onScreen) {
      started.current = true;
      clock.value = withTiming(ENTERED, {
        duration: ENTERED,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      });
    }
  }, [reduceMotion, onScreen, clock, shown]);
  return { clock, shown, still: reduceMotion === true };
}

/** A part that rises into place as a cascade (`slCasc`), `wait` ms into the entrance. */
export function useRise(clock: SharedValue<number>, wait: number) {
  return useAnimatedStyle(() => {
    const eased = riseEase(through(clock.value, wait, motion.cascade.duration));
    return {
      opacity: eased,
      transform: [{ translateY: (1 - eased) * motion.cascade.rise }],
    };
  });
}

/**
 * The card rises past its place and settles, each leg on the curve, as it is
 * uncovered from its foot up: the frame drops by the hidden part and its
 * inside lifts by as much, so only the uncovered part shows. Over the frame's
 * straight top, a wedge of the page's colour cuts its edge slanted. It stands
 * the card's `height` and is squeezed from the top, so the frames move it on
 * the UI thread with no layout (27.11 pass).
 */
export function useFrameEntrance(
  clock: SharedValue<number>,
  shown: SharedValue<number>,
  height: number,
) {
  const insideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -covered(clock.value) * height }],
  }));
  const frameStyle = useAnimatedStyle(() => {
    const { delay, duration, rise, overshoot, turn } = enter.card;
    const done = through(clock.value, delay, duration);
    const shift =
      done < turn
        ? rise - (rise + overshoot) * cardEase(done / turn)
        : overshoot * (cardEase((done - turn) / (1 - turn)) - 1);
    return {
      opacity: shown.value,
      transform: [{ translateY: shift + covered(clock.value) * height }],
    };
  });
  const cutStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: covered(clock.value, 'left') - covered(clock.value) }],
  }));
  return { insideStyle, frameStyle, cutStyle };
}

/** The slanted band under the card, rising into place. */
export function useBandEntrance(clock: SharedValue<number>) {
  return useAnimatedStyle(() => {
    const eased = bandEase(through(clock.value, enter.band.delay, enter.band.duration));
    return {
      transform: [{ rotate: card.band.turn }, { translateY: (1 - eased) * enter.band.rise }],
    };
  });
}

/** The title, growing and turning into place. */
export function useTitleEntrance(clock: SharedValue<number>) {
  return useAnimatedStyle(() => {
    const eased = titleEase(through(clock.value, enter.title.delay, enter.title.duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { scale: enter.title.scale + (1 - enter.title.scale) * eased },
        { rotate: `${String((1 - eased) * enter.title.turn)}deg` },
      ],
    };
  });
}

/** The Mascot, rising and turning into place. */
export function useMascotEntrance(clock: SharedValue<number>) {
  return useAnimatedStyle(() => {
    const eased = mascotEase(through(clock.value, enter.mascot.delay, enter.mascot.duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { translateY: (1 - eased) * enter.mascot.rise },
        { rotate: `${String((1 - eased) * enter.mascot.turn)}deg` },
      ],
    };
  });
}

/**
 * The Word plate at `index`, `width` wide, sliding in from its left to its
 * `turn`, one after the plate before (`fgWord`).
 */
export function useWordEntrance(
  clock: SharedValue<number>,
  index: number,
  width: number,
  turn: number,
) {
  return useAnimatedStyle(() => {
    const { delay, stagger, duration, behind, turn: startTurn } = enter.words;
    const eased = wordEase(through(clock.value, delay + index * stagger, duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { translateX: (eased - 1) * behind * width },
        { rotate: `${String(startTurn + (turn - startTurn) * eased)}deg` },
      ],
    };
  });
}

/** The shard at `index` on its `flight`, one after the one before, fading away (`fgShard`). */
export function useShardEntrance(clock: SharedValue<number>, index: number, flight: ShardFlight) {
  const { delay, stagger, duration, scale, peak } = enter.shards;
  return useAnimatedStyle(() => {
    const done = through(clock.value, delay + index * stagger, duration);
    const eased = shardEase(done);
    return {
      opacity: done < peak ? shardEase(done / peak) : 1 - shardEase((done - peak) / (1 - peak)),
      transform: [
        { translateX: eased * flight.x },
        { translateY: eased * flight.y },
        { rotate: `${String(eased * flight.turn)}deg` },
        { scale: scale + (1 - scale) * eased },
      ],
    };
  });
}
