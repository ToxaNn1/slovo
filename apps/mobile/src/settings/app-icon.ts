import type { AppIconOption } from '@slovo/ui';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useComposition } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { appIconPreviews, deviceAppIcons } from '@/settings/device-app-icons';

const { names } = editionStrings.settings.appIcons;

/** The icons the «Іконка застосунку» screen offers, each with its name and preview. */
export const appIconOptions: readonly AppIconOption[] = appIconPreviews.map(({ id, preview }) => ({
  id,
  name: names[id] ?? id,
  preview,
}));

/** The app icon of this iPhone: the icons, the one on the home screen and a way to put another there. */
export interface AppIconChoice {
  readonly options: readonly AppIconOption[];
  /** The id of the icon on the home screen; undefined while iOS answers. */
  readonly chosen: string | undefined;
  /** Its name, for the Settings row; undefined while iOS answers. */
  readonly chosenName: string | undefined;
  readonly choose: (id: string) => void;
}

/**
 * The app icon of this device, which iOS keeps and nothing syncs; undefined
 * on Android, in a build without the module and with `appIcons` off. A
 * choice shows at once and goes back when iOS refuses it; the Settings row
 * under the icon screen takes it too.
 */
export function useAppIcon(): AppIconChoice | undefined {
  const on = useEditionInEffect().isFeatureEnabled('appIcons');
  const { analytics } = useComposition();
  const icons = Platform.OS === 'ios' && on ? deviceAppIcons : undefined;
  const [chosen, setChosen] = useState<string>();
  useEffect(() => {
    let live = true;
    void icons?.current().then((id) => {
      if (live) setChosen(id);
    });
    const stop = icons?.onChosen(setChosen);
    return () => {
      live = false;
      stop?.();
    };
  }, [icons]);
  if (icons === undefined) return undefined;
  return {
    options: appIconOptions,
    chosen,
    chosenName: appIconOptions.find(({ id }) => id === chosen)?.name,
    choose: (id) => {
      const before = chosen;
      setChosen(id);
      void icons.choose(id).then((done) => {
        if (done) void analytics.appIconChosen(id);
        else setChosen(before);
      });
    },
  };
}
