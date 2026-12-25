import { appStoreLink, type AppStoreCampaign } from './site-path';

/**
 * SLOVO's package on Google Play (ADR 0238). Empty until the app is public
 * there: while it is, no Google Play badge shows, every link leads to the App
 * Store and nothing on the site speaks of Android. The launch sets it to
 * `app.slovo.uk`.
 */
export const GOOGLE_PLAY_ID: string = '';

/** The store a visitor's device takes apps from: Google Play, the App Store, or neither (a computer). */
export type DeviceStore = 'android' | 'ios' | 'other';

/**
 * The store of the device behind a user agent. An iPad that asks for the
 * desktop site calls itself a Mac and reads as a computer: it is shown both
 * stores and its link still leads to the App Store.
 */
export function storeOf(userAgent: string): DeviceStore {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  return 'other';
}

/**
 * SLOVO's Google Play page with the place on the site in its install
 * referrer, so the Play Console shows which place brought the install; none
 * while SLOVO is not on Google Play.
 */
export function googlePlayLink(
  campaign: AppStoreCampaign,
  playId: string = GOOGLE_PLAY_ID,
): string | undefined {
  if (playId === '') return undefined;
  const referrer = new URLSearchParams({ utm_source: 'site', utm_campaign: campaign });
  const query = new URLSearchParams({ id: playId, referrer: referrer.toString() });
  return `https://play.google.com/store/apps/details?${query.toString()}`;
}

/** The store link a device gets: Google Play on Android once SLOVO is there, else the App Store. */
export function storeLink(
  campaign: AppStoreCampaign,
  store: DeviceStore,
  playId: string = GOOGLE_PLAY_ID,
): string {
  const play = store === 'android' ? googlePlayLink(campaign, playId) : undefined;
  return play ?? appStoreLink(campaign);
}
