/**
 * The short links in the social profiles (`/tt` for TikTok, `/ig` for
 * Instagram, `public/_redirects`) open the landing with `?from=<network>`.
 * Every store link on the page then carries the network in its campaign
 * (`ct=tt_site_hero` in the App Store, `utm_campaign=tt_site_hero` in a Google
 * Play link's install referrer), so the store shows which network brought a
 * download.
 */
export type SocialSource = 'tt' | 'ig';

const SOURCES: readonly SocialSource[] = ['tt', 'ig'];

/** The network in the address's query string, or null when there is none. */
export function socialSourceFrom(search: string): SocialSource | null {
  const from = new URLSearchParams(search).get('from');
  return SOURCES.find((source) => source === from) ?? null;
}

/** The campaign with the network put before it, or null when it has none or names one already. */
function marked(campaign: string | null, source: SocialSource): string | null {
  if (campaign === null || SOURCES.some((s) => campaign.startsWith(`${s}_`))) return null;
  return `${source}_${campaign}`;
}

/** The store link, App Store or Google Play, with the network put before its campaign. */
export function withSocialSource(href: string, source: SocialSource): string {
  const url = new URL(href);
  if (url.hostname === 'play.google.com') {
    const referrer = new URLSearchParams(url.searchParams.get('referrer') ?? '');
    const campaign = marked(referrer.get('utm_campaign'), source);
    if (campaign === null) return href;
    referrer.set('utm_campaign', campaign);
    url.searchParams.set('referrer', referrer.toString());
    return url.href;
  }
  const campaign = marked(url.searchParams.get('ct'), source);
  if (campaign === null) return href;
  url.searchParams.set('ct', campaign);
  return url.href;
}
