import { TapsProvider } from '@slovo/ui';
import { useSegments } from 'expo-router';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';

import { useShell } from '../shell-value';

/**
 * Tells the composition each named control tapped below (ADR 0068): the
 * screen by its route, e.g. `/entry/[id]`, as `ScreenViews` names it, and the
 * control by its test ID; the Core sends only a plain control name, never
 * a label's text or where the finger was.
 */
export function ScreenTaps({ children }: { children: ReactNode }) {
  const { composition } = useShell();
  const screen = `/${useSegments().join('/')}`;
  // The route is read at the tap, not built into the call: a call that stays the same across
  // navigations draws no control again, as one new on each push and pop drew every one of them.
  const onScreen = useRef(screen);
  useEffect(() => {
    onScreen.current = screen;
  }, [screen]);
  const tapped = useCallback(
    (control: string) => {
      const at = onScreen.current;
      // The event never fails; a composition that fails to open is reported where it opens.
      composition.opened().then(
        (open) => open.analytics.controlTapped(at, control),
        () => undefined,
      );
    },
    [composition],
  );
  return <TapsProvider tapped={tapped}>{children}</TapsProvider>;
}
