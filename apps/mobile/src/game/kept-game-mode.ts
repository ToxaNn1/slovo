import type { AppStore } from '../edition/active-edition';
import { deviceAppStore } from '../edition/device-app-store';
import { edition } from '../edition/edition';

/** The key of the mode last picked on the Edition's Game hub in the app-level store. */
const keyOf = (editionId: string) => `gameHubMode.${editionId}`;

/** The mode last picked on the hub, kept on the device across app runs; nothing when none was kept. */
export function keptGameMode(
  store: AppStore = deviceAppStore,
  editionId = edition.id,
): string | undefined {
  const kept = store.get(keyOf(editionId));
  return kept === undefined || kept === '' ? undefined : kept;
}

/** Keeps the mode picked on the hub on the device. */
export function keepGameMode(
  modeId: string,
  store: AppStore = deviceAppStore,
  editionId = edition.id,
): void {
  store.set(keyOf(editionId), modeId);
}
