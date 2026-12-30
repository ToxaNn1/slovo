'use no memo';
// Reanimated code: the React Compiler skips this module.

import { createContext, useContext, useEffect } from 'react';
import { useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** What moves or touches a card on screen, which keeps it from being at rest. */
export type RestHold = 'touch' | 'scroll' | 'swipe' | 'turn';

/** Tells the card around it what holds it from rest, and when that is over. */
export type HoldRest = (hold: RestHold, on: boolean) => void;

/** Outside a card that waits for its rest nothing listens. */
const CardRestContext = createContext<HoldRest>(() => undefined);

/** Hears what holds the card under it from rest; `HoldRest` is stable. */
export const CardRestProvider = CardRestContext.Provider;

export function useHoldRest(): HoldRest {
  return useContext(CardRestContext);
}

/** Holds the card from rest while `moving`, a worklet, answers true on the UI thread. */
export function useHoldsRestWhile(hold: RestHold, moving: () => boolean): void {
  const holdRest = useHoldRest();
  useAnimatedReaction(moving, (now, before) => {
    if (now !== (before ?? false)) scheduleOnRN(holdRest, hold, now);
  });
  useEffect(
    () => () => {
      holdRest(hold, false);
    },
    [holdRest, hold],
  );
}
