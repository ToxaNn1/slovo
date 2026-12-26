import { StreakReturnSheet } from '@slovo/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { useComposition } from '../composition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useSplashOver } from '../shell/splash-over';
import { useShown } from '../shown-in-effect';

/** The offer the sheet holds while it shows: the missed day and the Streak it brings back. */
interface Held {
  readonly missed: string;
  readonly streak: number;
  readonly visible: boolean;
}

/**
 * The sheet «Повернути серію?» over the Dashboard and the Feed (ADR 0244),
 * on the one the reader is on: it opens once a Streak return is on offer on
 * this device, while the reader shows the Streak, after the launch splash and
 * the onboarding, and keeps that it was shown, so it opens once for its missed day.
 * «Повернути» returns the Streak; «Почати нову» and a tap beside it close it.
 */
export function StreakReturnOffer() {
  const { streakReturn, onboarding } = useComposition();
  const streakShown = useShown().streak;
  // Two plain values, as a snapshot must stay the same while nothing changes.
  const missed = useSubscribed(streakReturn, ({ offer }) => offer?.missed);
  const streak = useSubscribed(streakReturn, ({ offer }) => offer?.streak);
  const onboarded = useSubscribed(onboarding, ({ state }) => state.status === 'finished');
  const focused = useIsFocused();
  const splashOver = useSplashOver();
  const inView = focused && splashOver && onboarded;
  const [held, setHeld] = useState<Held | undefined>(undefined);
  if (
    inView &&
    streakShown &&
    missed !== undefined &&
    streak !== undefined &&
    held?.missed !== missed
  ) {
    // A new offer: held from this render on, as it leaves the offer once kept as shown.
    setHeld({ missed, streak, visible: true });
  }
  const heldMissed = held?.missed;
  useEffect(() => {
    if (heldMissed !== undefined)
      void keep('the Streak return shown', streakReturn.shown(heldMissed));
  }, [heldMissed, streakReturn]);
  const close = () => {
    if (held !== undefined) setHeld({ ...held, visible: false });
  };
  return (
    <StreakReturnSheet
      visible={held?.visible === true && streakShown}
      streak={held?.streak ?? 0}
      onReturn={() => {
        close();
        void keep('the Streak return', streakReturn.accept());
      }}
      onStartNew={close}
    />
  );
}
