import { createContext, type ReactNode } from 'react';

import { useSystemReduceMotion } from './system-reduce-motion';

/** Whether the reader turned on «Менше руху» in the app's Settings. */
export const ReduceMotionSettingContext = createContext(false);

/**
 * The system's Reduce Motion as a provider asked it once for everything below:
 * `undefined` until the system answers. `null` outside a provider, where each
 * animation asks the system itself.
 */
export const SystemReduceMotionContext = createContext<{
  readonly enabled: boolean | undefined;
} | null>(null);

/**
 * Gives every animation below the reader's «Менше руху» choice. It joins the
 * system's Reduce Motion: either one turns every animation into its calmer
 * variant. It asks the system once for all of them, so an animation that
 * mounts once the answer came knows it in its first render and never draws
 * again for it.
 */
export function ReduceMotionProvider({
  reduceMotion,
  children,
}: {
  reduceMotion: boolean;
  children: ReactNode;
}) {
  const enabled = useSystemReduceMotion(true);
  return (
    <ReduceMotionSettingContext value={reduceMotion}>
      <SystemReduceMotionContext value={{ enabled }}>{children}</SystemReduceMotionContext>
    </ReduceMotionSettingContext>
  );
}
