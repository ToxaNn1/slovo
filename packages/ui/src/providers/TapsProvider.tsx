import { createContext, useContext, type ReactNode } from 'react';

/** What a tap of a named control tells: the control's test ID, nothing of its label or where on it. */
export type ControlTapped = (control: string) => void;

const noTaps: ControlTapped = () => undefined;

const TapsContext = createContext<ControlTapped>(noTaps);

/**
 * Tells `tapped` the test ID of every named control tapped below: a Button,
 * an IconButton, a TabBarButton or another PressedTile with a `testID`, and
 * a tab of an Entry card. The shell sends it on as a tap with the screen's
 * route (ADR 0068). Without it, a tap tells nothing.
 */
export function TapsProvider({ tapped, children }: { tapped: ControlTapped; children: ReactNode }) {
  return <TapsContext value={tapped}>{children}</TapsContext>;
}

/**
 * What tells the nearest `TapsProvider` a tap, for a component that names
 * several controls of its own, such as the tabs of an Entry card.
 */
export function useTaps(): ControlTapped {
  return useContext(TapsContext);
}

/**
 * Wraps a control's press so a tap of it is told to the nearest
 * `TapsProvider` first, by its test ID; a control with none tells nothing.
 */
export function useTapped<Args extends unknown[]>(
  testID: string | undefined,
  onPress: ((...args: Args) => void) | null | undefined,
): ((...args: Args) => void) | undefined {
  const tapped = useContext(TapsContext);
  if (onPress === undefined || onPress === null) return undefined;
  if (testID === undefined) return onPress;
  return (...args) => {
    tapped(testID);
    onPress(...args);
  };
}
