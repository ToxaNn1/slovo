import type { AppStore } from '../edition/active-edition';
import { deviceAppStore } from '../edition/device-app-store';
import { edition } from '../edition/edition';

/** The key of whether a mode's rules were shown, in the app-level store. */
const keyOf = (editionId: string, modeId: string) => `gameRulesSeen.${editionId}.${modeId}`;

/** Whether the rules of the mode were shown before its first Game on this device. */
export function gameRulesSeen(
  modeId: string,
  store: AppStore = deviceAppStore,
  editionId = edition.id,
): boolean {
  return store.get(keyOf(editionId, modeId)) === 'seen';
}

/** Keeps on the device that the rules of the mode were shown, so they show before no other Game. */
export function seeGameRules(
  modeId: string,
  store: AppStore = deviceAppStore,
  editionId = edition.id,
): void {
  store.set(keyOf(editionId, modeId), 'seen');
}
