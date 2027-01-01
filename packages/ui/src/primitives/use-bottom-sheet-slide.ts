'use no memo';
// Reanimated code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability, react-hooks/refs, react-hooks/set-state-in-effect -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  useAnimatedStyle,
  useDerivedValue,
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
import { useBottomSheetKeyboard } from './use-bottom-sheet-keyboard';

/** Where a sheet's panel is laid out: its top edge and its height. */
export interface SheetPlace {
  readonly y: number;
  readonly height: number;
}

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
  /** Takes where the panel is laid out: starts a waiting slide, or eases an open sheet to its new height. */
  readonly onPlace: (place: SheetPlace) => void;
  /** Takes how tall the Modal's own window is, which the keyboard covers from below. */
  readonly onWindowHeight: (height: number) => void;
  /** The leaving Modal is off the screen. */
  readonly onModalDismiss: () => void;
  /** Holds the sheet above the keyboard. */
  readonly roomStyle: AnimatedStyle<ViewStyle>;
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
  ready,
  reduceMotion,
  onDismissed,
}: {
  shown: boolean;
  /** Whether what the sheet shows is drawn, so it may slide in. */
  ready: boolean;
  reduceMotion: boolean;
  onDismissed: (() => void) | undefined;
}): BottomSheetSlide {
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState<boolean | 'leaving'>(shown);
  const { room, onWindowHeight } = useBottomSheetKeyboard({
    mounted: mounted === true,
    shown,
    reduceMotion,
  });
  /** 0 while away, 1 while open. */
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(windowHeight);
  /** How far the panel still sits from where its new height puts it, easing to 0. */
  const resize = useSharedValue(0);
  /** Where the panel's bottom edge was laid out last. */
  const panelBottom = useRef(0);
  const wasVisible = useRef(false);
  const flick = useRef<number | undefined>(undefined);
  // Read through a ref, so a new callback each render does not restart the slide.
  const onDismissedRef = useRef(onDismissed);
  onDismissedRef.current = onDismissed;

  /** Whether the panel of this mount has laid out, so its height is known. */
  const laidOut = useRef(false);
  /** Whether an open waits for the panel's first layout, and for its content, to start its slide. */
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
  const slideWhenReady = useCallback(() => {
    if (!ready || !laidOut.current || !slidePending.current) return;
    slidePending.current = false;
    slideIn();
  }, [ready, slideIn]);
  useEffect(slideWhenReady, [slideWhenReady]);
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

  const onPlace = ({ y, height: measured }: SheetPlace) => {
    // The keyboard moves the bottom edge, also as it squeezes a tall sheet: that is not a change
    // of its content, which leaves the bottom where it is, to a rounding of the layout.
    const bottom = y + measured;
    const stood = Math.abs(bottom - panelBottom.current) < 1;
    panelBottom.current = bottom;
    // An open sheet whose content changed keeps its top where it was for a
    // frame and eases it to the new height. A Reanimated `layout` did not
    // run inside the Modal.
    const grew = measured - height.value;
    if (
      grew !== 0 &&
      stood &&
      laidOut.current &&
      !slidePending.current &&
      !reduceMotion &&
      wasVisible.current
    ) {
      resize.value = grew + resize.value;
      resize.value = withTiming(0, RESIZE);
    }
    height.value = measured;
    laidOut.current = true;
    slideWhenReady();
  };

  // The room goes with the slide, so a keyboard slower than the sheet leaves nothing of it behind.
  const roomNow = useDerivedValue(
    () => room.value * (reduceMotion ? 1 : Math.min(progress.value, 1)),
  );
  const roomStyle = useAnimatedStyle(() => ({ paddingBottom: roomNow.value }));
  /** How far down from its place the sheet is drawn. */
  const down = useDerivedValue(
    () => (reduceMotion ? 0 : (1 - progress.value) * height.value) + drag.value + resize.value,
  );
  const opacity = useDerivedValue(() => (reduceMotion ? Math.min(progress.value, 1) : 1));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: down.value }],
    opacity: opacity.value,
  }));
  // The sheet's fill goes on from its bottom edge to the screen's: a sheet that shrank sits higher
  // while it eases down, and a keyboard can be gone before the sheet has come down after it. It
  // overlaps the sheet by a point, so no seam shows between them as they move; under Reduce Motion
  // they stand still and fade, where the overlap would show as a line.
  const overlap = reduceMotion ? 0 : 1;
  const underStyle = useAnimatedStyle(() => {
    const gap = roomNow.value - down.value;
    return { height: gap > 0 ? gap + overlap : 0, opacity: opacity.value };
  });
  // The scrim lightens as the sheet goes down, so it fades with a drag that closes it too.
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * (1 - Math.min(drag.value / height.value, 1)),
  }));

  return {
    mounted,
    drag,
    flick,
    onPlace,
    onWindowHeight,
    onModalDismiss,
    roomStyle,
    sheetStyle,
    scrimStyle,
    underStyle,
  };
}
