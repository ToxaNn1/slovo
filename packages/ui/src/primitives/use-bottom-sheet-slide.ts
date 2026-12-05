'use no memo';
// Reanimated code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability, react-hooks/refs, react-hooks/set-state-in-effect -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion } from '../tokens';
import { DRAG_SPRING, RESIZE, SLIDE_IN, SLIDE_OUT } from './BottomSheetMotion';
import { REDUCED_FADE } from './timing';

/** How a sheet slides in and out, eases to a new height, and when its Modal is on screen. */
export interface BottomSheetSlide {
  /**
   * Whether the Modal is on screen: `'leaving'` once the sheet has slid away
   * while iOS still takes its Modal off the screen.
   */
  readonly mounted: boolean | 'leaving';
  /** How far a drag has moved the sheet down. */
  readonly drag: SharedValue<number>;
  /** The velocity a drag that closed the sheet let go at, until the sheet leaves. */
  readonly flick: RefObject<number | undefined>;
  /** Takes the panel's measured height: starts a waiting slide, or eases an open sheet to it. */
  readonly onHeight: (measured: number) => void;
  /** The leaving Modal is off the screen. */
  readonly onModalDismiss: () => void;
  readonly sheetStyle: AnimatedStyle<ViewStyle>;
  readonly scrimStyle: AnimatedStyle<ViewStyle>;
  readonly underStyle: AnimatedStyle<ViewStyle>;
}

/**
 * Slides the sheet up when `shown` turns true (with Reduce Motion a fade) and
 * away when it turns false, carrying on a drag that closed it; `onDismissed`
 * runs once its Modal is off the screen.
 */
export function useBottomSheetSlide({
  shown,
  reduceMotion,
  onDismissed,
}: {
  shown: boolean;
  reduceMotion: boolean;
  onDismissed: (() => void) | undefined;
}): BottomSheetSlide {
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState<boolean | 'leaving'>(shown);
  /** 0 while away, 1 while open. */
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(windowHeight);
  /** How far the panel still sits from where its new height puts it, easing to 0. */
  const resize = useSharedValue(0);
  const wasVisible = useRef(false);
  const flick = useRef<number | undefined>(undefined);
  // Read through a ref, so a new callback each render does not restart the slide.
  const onDismissedRef = useRef(onDismissed);
  onDismissedRef.current = onDismissed;

  /** Whether the panel of this mount has laid out, so its height is known. */
  const laidOut = useRef(false);
  /** Whether an open waits for the panel's first layout to start its slide. */
  const slidePending = useRef(false);
  const slideIn = useCallback(() => {
    progress.value = reduceMotion
      ? withTiming(1, REDUCED_FADE)
      : withSequence(
          withTiming(1 + motion.sheet.overshoot.distance / height.value, {
            ...SLIDE_IN,
            duration: SLIDE_IN.duration * motion.sheet.overshoot.share,
          }),
          withTiming(1, {
            ...SLIDE_IN,
            duration: SLIDE_IN.duration * (1 - motion.sheet.overshoot.share),
          }),
        );
  }, [progress, height, reduceMotion]);
  /** The sheet has slid away: its Modal leaves, and `onDismissed` runs once it is gone. */
  const slidAway = () => {
    laidOut.current = false;
    slidePending.current = false;
    // iOS takes a Modal off the screen after React lets it go, and a modal it
    // is asked to present meanwhile is dismissed with it (TestFlight 29.11:
    // the system share sheet of a Collection flashed and died). Its
    // `onDismiss` says when the Modal is gone; Android has none and needs none.
    if (Platform.OS === 'ios') {
      setMounted('leaving');
      return;
    }
    setMounted(false);
    onDismissedRef.current?.();
  };
  const onModalDismiss = () => {
    // A sheet opened again while its Modal was leaving keeps it.
    setMounted((was) => (was === 'leaving' ? false : was));
    onDismissedRef.current?.();
  };

  useEffect(() => {
    if (shown) {
      setMounted(true);
      flick.current = undefined;
      drag.value = 0;
      // A sheet that opens anew slides once its panel is on screen and
      // measured, not while the Modal still mounts (27.11 pass: the first
      // frames ran unseen, so the sheet showed up partway, its overshoot cut).
      if (laidOut.current) slideIn();
      else slidePending.current = true;
      wasVisible.current = true;
    } else {
      // A sheet closed before its panel laid out has no slide in to start.
      slidePending.current = false;
      // Nothing to slide out unless it was open: a slide-out started on mount
      // would unmount a sheet that opens before it ends.
      if (!wasVisible.current) return;
      wasVisible.current = false;
      const velocity = flick.current;
      flick.current = undefined;
      const gone = (finished?: boolean) => {
        'worklet';
        if (finished !== true) return;
        scheduleOnRN(slidAway);
      };
      // A drag that closed it carries on down from where the finger left it,
      // and leaves it away, so the next open slides up again.
      if (velocity !== undefined && !reduceMotion) {
        drag.value = withSpring(height.value, { ...DRAG_SPRING, velocity }, (finished) => {
          'worklet';
          if (finished === true) progress.value = 0;
          gone(finished);
        });
      } else {
        progress.value = withTiming(0, SLIDE_OUT, gone);
      }
    }
    // The shared values are stable, so only `shown` starts a slide; a change
    // of Reduce Motion runs it again towards the same end, which moves nothing.
  }, [shown, reduceMotion, drag, progress, height, slideIn]);

  const onHeight = (measured: number) => {
    // An open sheet whose content changed keeps its top where it was for a
    // frame and eases it to the new height. A Reanimated `layout` did not
    // run inside the Modal.
    if (laidOut.current && !slidePending.current && !reduceMotion && wasVisible.current) {
      resize.value = measured - height.value + resize.value;
      resize.value = withTiming(0, RESIZE);
    }
    height.value = measured;
    laidOut.current = true;
    if (!slidePending.current) return;
    slidePending.current = false;
    slideIn();
  };

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          (reduceMotion ? 0 : (1 - progress.value) * height.value) + drag.value + resize.value,
      },
    ],
    opacity: reduceMotion ? Math.min(progress.value, 1) : 1,
  }));
  // The scrim lightens as the sheet goes down, so it fades with a drag that closes it too.
  // A sheet that shrank sits higher while it eases down: its fill covers the gap under it.
  const underStyle = useAnimatedStyle(() => ({ height: Math.max(-resize.value, 0) }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * (1 - Math.min(drag.value / height.value, 1)),
  }));

  return { mounted, drag, flick, onHeight, onModalDismiss, sheetStyle, scrimStyle, underStyle };
}
