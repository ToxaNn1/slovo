import { TapsProvider } from '@slovo/ui';
import { useSegments } from 'expo-router';
import { useCallback, type ReactNode } from 'react';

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
  const tapped = useCallback(
    (control: string) => {
      // The event never fails; a composition that fails to open is reported where it opens.
      composition.opened().then(
        (open) => open.analytics.controlTapped(screen, control),
        () => undefined,
      );
    },
    [composition, screen],
  );
  return <TapsProvider tapped={tapped}>{children}</TapsProvider>;
}
