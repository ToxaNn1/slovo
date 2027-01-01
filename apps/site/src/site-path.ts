/**
 * A path on the site from its root, so a link works from the landing and from
 * a Word page alike: `uk/privacy` → `/uk/privacy`.
 */
export function sitePath(path = ''): string {
  return `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${path}`;
}

/** SLOVO's id in the App Store. */
export const APP_STORE_ID = '6839821318';

/** SLOVO's App Store page; Apple sends each visitor to their own country's store. */
export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;

/** SLOVO's provider token in App Store Connect; it lets App Analytics count a campaign. */
const APP_STORE_PROVIDER_TOKEN = '129880892';

/** The place on the site an App Store link sits on, as App Analytics shows it. */
export type AppStoreCampaign = 'site_header' | 'site_hero' | 'site_cta' | 'site_word' | 'site_qr';

/**
 * The App Store page through a campaign link, so App Analytics shows which
 * place on the site brought the download. The QR code in `public/app-store-qr.svg`
 * leads to `/app`, which gives the same link with `ct=site_qr` (stores.ts).
 */
export function appStoreLink(campaign: AppStoreCampaign): string {
  return `https://apps.apple.com/app/apple-store/id${APP_STORE_ID}?pt=${APP_STORE_PROVIDER_TOKEN}&ct=${campaign}&mt=8`;
}
