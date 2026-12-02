import { getLocales } from 'expo-localization';

import { chooseActiveEdition } from './active-edition';
import { deviceAppStore } from './device-app-store';
import type { EditionRegistry } from './registry';

/** The active Edition of this run on the device, from its registry. */
export function deviceActiveEdition(registry: EditionRegistry): string {
  return chooseActiveEdition({
    editionIds: registry.ids,
    defaultId: registry.defaultId,
    deviceLanguages: getLocales().flatMap(({ languageCode }) => languageCode ?? []),
    appStore: deviceAppStore,
  });
}
