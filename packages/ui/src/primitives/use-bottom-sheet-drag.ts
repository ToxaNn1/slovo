'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability, react-hooks/refs -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
  type ComposedGesture,
  type PanGestureConfig,
  type TapGestureConfig,
} from 'react-native-gesture-handler';
import { withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion } from '../tokens';
import { DRAG_SPRING } from './BottomSheetMotion';
import type { SheetPull } from './BottomSheetPull';

/**
 * How a sheet follows a drag down, on its top strip or its body's
 * `SheetScrollView`, and closes or springs back once it is let go; a tap on
 * the strip closes it. `pull` is what the body drags, and is undefined for a
 * sheet without `onClose`.
 */
export function useBottomSheetDrag({
  onClose,
  shown,
  reduceMotion,
  drag,
  flick,
  testID,
}: {
  onClose: (() => void) | undefined;
  shown: boolean;
  reduceMotion: boolean;
  drag: SharedValue<number>;
  flick: RefObject<number | undefined>;
  testID: string | undefined;
}): { pull: SheetPull | undefined; strip: ComposedGesture } {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closable = onClose !== undefined;
  // Stable, so the memoised configs below change only with what they draw on.
  /** Counts the drags that asked to close, so the render after each can tell whether the owner refused. */
  const [closeAsks, setCloseAsks] = useState(0);
  const closeByDrag = useCallback(
    (velocity: number) => {
      flick.current = velocity;
      setCloseAsks((asks) => asks + 1);
      onCloseRef.current?.();
    },
    [flick],
  );
  // An owner that agrees closes in the same render; one that keeps the sheet
  // open leaves it where the finger left it, so it springs back in place.
  // Reads `shown` and Reduce Motion as they are, so only a new ask checks again.
  const keptOpen = useEffectEvent(() => {
    if (!shown || flick.current === undefined) return;
    const velocity = flick.current;
    flick.current = undefined;
    drag.value = reduceMotion ? 0 : withSpring(0, { ...DRAG_SPRING, velocity });
  });
  useEffect(() => {
    if (closeAsks > 0) keptOpen();
  }, [closeAsks]);
  const close = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  const pull = useMemo(
    (): SheetPull => ({
      follow: (translationY) => {
        'worklet';
        drag.value = Math.max(translationY, 0);
      },
      release: (translationY, velocityY) => {
        'worklet';
        if (
          closable &&
          (translationY > motion.sheet.close.distance || velocityY > motion.sheet.close.velocity)
        ) {
          scheduleOnRN(closeByDrag, velocityY);
        } else if (reduceMotion) {
          // Under Reduce Motion the sheet is simply back in place.
          drag.value = 0;
        } else {
          drag.value = withSpring(0, { ...DRAG_SPRING, velocity: velocityY });
        }
      },
    }),
    [closable, reduceMotion, drag, closeByDrag],
  );
  // Only a sheet with `onClose` has the top strip that takes the drag.
  // Memoised configs, as Gesture Handler asks; each callback says it is a worklet.
  const panConfig = useMemo(
    (): PanGestureConfig => ({
      onUpdate: ({ translationY }) => {
        'worklet';
        pull.follow(translationY);
      },
      onDeactivate: ({ translationY, velocityY }) => {
        'worklet';
        pull.release(translationY, velocityY);
      },
      testID: testID === undefined ? undefined : `${testID}-drag`,
    }),
    [pull, testID],
  );
  const pan = usePanGesture(panConfig);
  // A tall sheet leaves the scrim little more than the corner over its slant,
  // which the strip covers: a tap there closes the sheet, as on the scrim.
  const tapConfig = useMemo(
    (): TapGestureConfig => ({
      onDeactivate: ({ canceled }) => {
        'worklet';
        if (!canceled && closable) scheduleOnRN(close);
      },
      testID: testID === undefined ? undefined : `${testID}-tap`,
    }),
    [closable, testID, close],
  );
  const tap = useTapGesture(tapConfig);
  const strip = useCompetingGestures(pan, tap);
  return { pull: closable ? pull : undefined, strip };
}
