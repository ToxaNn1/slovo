import type { AppStore } from '../edition/active-edition';
import { deviceAppStore } from '../edition/device-app-store';

/** The key of when the sheet «Є нова версія!» last showed, in the app-level store. */
const ASKED_AT = 'forceUpdate.askedAt';

/** How long the sheet leaves the reader alone after it showed: three days. */
const QUIET_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Whether the sheet may ask again: it never showed on this device, or three
 * days passed since. A time ahead of the clock, which a clock set back leaves,
 * counts as none.
 */
export function updateAskDue(now: Date, store: AppStore = deviceAppStore): boolean {
  const asked = Date.parse(store.get(ASKED_AT) ?? '');
  const since = now.getTime() - asked;
  return Number.isNaN(since) || since < 0 || since >= QUIET_MS;
}

/** Keeps on the device that the sheet showed. */
export function keepUpdateAsked(now: Date, store: AppStore = deviceAppStore): void {
  store.set(ASKED_AT, now.toISOString());
}
