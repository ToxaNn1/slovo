import { useContext } from 'react';

import { ReduceMotionSettingContext, SystemReduceMotionContext } from './ReduceMotionProvider';
import { useSystemReduceMotion } from './system-reduce-motion';

/**
 * Whether the reader turned on Reduce Motion in the system settings or
 * «Менше руху» in the app, or `undefined` until the system has answered while
 * «Менше руху» is off. For an animation that starts on mount and must not
 * begin in its full form for a reader who turned it off. Under a
 * `ReduceMotionProvider` it reads the provider's one answer; outside one it
 * asks the system itself.
 */
export function useReduceMotionKnown(): boolean | undefined {
  const setting = useContext(ReduceMotionSettingContext);
  const provided = useContext(SystemReduceMotionContext);
  const own = useSystemReduceMotion(provided === null);
  return setting || (provided === null ? own : provided.enabled);
}

/**
 * As `useReduceMotionKnown`, but asked of the system afresh on each mount, even
 * under a provider: for a view that comes and goes on its own clock, such as a
 * toast, which waits for the answer before it comes in and starts its time.
 */
export function useReduceMotionAskedAfresh(): boolean | undefined {
  const setting = useContext(ReduceMotionSettingContext);
  const own = useSystemReduceMotion(true);
  return setting || own;
}

/**
 * Whether the reader turned on Reduce Motion in the system settings or
 * «Менше руху» in the app. It follows both while the app runs; every animation has a calmer
 * variant for it (`docs/design/README.md`).
 */
export function useReduceMotion(): boolean {
  return useReduceMotionKnown() === true;
}
