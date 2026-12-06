'use no memo';
// Gesture-handler and Worklets code: the React Compiler skips this module.

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { usePanGesture, type PanGestureConfig } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** What a point of the trace lands on: its index among the targets and the place handed on. */
export interface TraceHit<P> {
  readonly index: number;
  readonly place: P;
}

/**
 * What follows a drag on the UI thread, to draw it in the frame of the touch
 * rather than after the app has answered: each target as the finger reaches
 * it, the finger's point as it moves, and the drag's end, lifted or cancelled.
 * Memoised worklets.
 */
export interface TraceFollow {
  readonly reach: (index: number) => void;
  readonly move: (x: number, y: number) => void;
  readonly end: () => void;
}

/**
 * The drag of a trace: each target the finger reaches is handed to `onExtend`
 * once, until it moves on to another, and lifting the finger calls `onRelease`.
 * A drag the system cancels or that fails, such as for a call or Control
 * Centre, calls `onCancel` instead: the trace is not the reader's answer.
 * `hit` is a memoised worklet that finds the target under a point, if any;
 * `follow` hears of the same drag on the UI thread.
 */
export function useTraceDrag<P>({
  hit,
  enabled,
  testID,
  follow,
  onExtend,
  onRelease,
  onCancel,
}: {
  hit: (x: number, y: number) => TraceHit<P> | undefined;
  enabled: boolean;
  testID: string;
  follow: TraceFollow;
  onExtend: (place: P) => void;
  onRelease: () => void;
  onCancel: () => void;
}) {
  const last = useSharedValue(-1);
  const handlers = useRef({ onExtend, onRelease, onCancel });
  useEffect(() => {
    handlers.current = { onExtend, onRelease, onCancel };
  });
  const extend = useCallback((place: P) => {
    handlers.current.onExtend(place);
  }, []);
  const release = useCallback(() => {
    handlers.current.onRelease();
  }, []);
  const cancel = useCallback(() => {
    handlers.current.onCancel();
  }, []);

  // Gesture Handler asks for a memoised config: a new one on each render
  // sends the gesture's worklets to the UI thread again, for every target a
  // trace crosses. A config built outside the hook's call is not workletized
  // for us, so each callback says so.
  const config = useMemo((): PanGestureConfig => {
    const reach = (x: number, y: number) => {
      'worklet';
      follow.move(x, y);
      const at = hit(x, y);
      if (at === undefined || at.index === last.value) return;
      last.value = at.index;
      follow.reach(at.index);
      scheduleOnRN(extend, at.place);
    };
    return {
      enabled,
      minDistance: 0,
      onBegin: ({ x, y }) => {
        'worklet';
        last.value = -1;
        reach(x, y);
      },
      onActivate: ({ x, y }) => {
        'worklet';
        reach(x, y);
      },
      onUpdate: ({ x, y }) => {
        'worklet';
        reach(x, y);
      },
      onFinalize: ({ canceled }) => {
        'worklet';
        last.value = -1;
        follow.end();
        scheduleOnRN(canceled ? cancel : release);
      },
      // How a component test finds the drag; Gesture Handler reads it in Jest only.
      testID: `${testID}-trace`,
    };
  }, [enabled, testID, hit, follow, last, extend, release, cancel]);
  return usePanGesture(config);
}
