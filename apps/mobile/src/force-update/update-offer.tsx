import type { ForceUpdateFacts } from '@slovo/core';
import { UpdateSheet, useModalOnScreen } from '@slovo/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { useComposition } from '../composition';
import { deviceClock } from '../device/device-clock';
import { deviceFacts } from '../device/device-facts';
import { useSubscribed } from '../opening';
import { useSplashOver } from '../shell/splash-over';
import { useShown } from '../shown-in-effect';
import { useForceUpdate } from './force-update';
import { openStore } from '../edition/store-link';
import { keepUpdateAsked, updateAskDue } from './update-asked';

/**
 * The sheet «Є нова версія!» over the Dashboard alone, so it never stops a
 * Game or reading: it opens below the soft minimum (ADR 0089), after the
 * launch splash and the onboarding and once no other sheet or celebration is up or due, at
 * most once an app run and once in three days. «Оновити» opens the store;
 * «Пізніше» and a tap beside it close it.
 */
export function UpdateOffer({ device = deviceFacts }: { device?: ForceUpdateFacts }) {
  const { onboarding, streakReturn } = useComposition();
  const wanted = useForceUpdate(device) === 'sheet';
  const onboarded = useSubscribed(onboarding, ({ state }) => state.status === 'finished');
  const streakOffered = useSubscribed(streakReturn, ({ offer }) => offer !== undefined);
  const streakShown = useShown().streak;
  const focused = useIsFocused();
  const splashOver = useSplashOver();
  const modalOnScreen = useModalOnScreen();
  const [asking, setAsking] = useState<'due' | 'open' | 'done'>(() =>
    updateAskDue(deviceClock.now()) ? 'due' : 'done',
  );
  // The Streak return goes first: it is on offer for one day alone.
  const free = !modalOnScreen && !(streakOffered && streakShown);
  if (asking === 'due' && wanted && focused && splashOver && onboarded && free) setAsking('open');
  const open = asking === 'open';
  useEffect(() => {
    if (open) keepUpdateAsked(deviceClock.now());
  }, [open]);
  const close = () => {
    setAsking('done');
  };
  return (
    <UpdateSheet
      visible={open}
      onUpdate={() => {
        close();
        openStore(device.platform);
      }}
      onLater={close}
    />
  );
}
