/**
 * The short links in the social profiles (`/tt` for TikTok, `/ig` for
 * Instagram, `public/_redirects`) open the landing with `?from=<network>`.
 * Every App Store link on the page then carries the network in its campaign
 * (`ct=tt_site_hero`), so App Analytics shows which network brought a download.
 */
export type SocialSource = 'tt' | 'ig';

const SOURCES: readonly SocialSource[] = ['tt', 'ig'];

/** The network in the address's query string, or null when there is none. */
export function socialSourceFrom(search: string): SocialSource | null {
  const from = new URLSearchParams(search).get('from');
  return SOURCES.find((source) => source === from) ?? null;
}

/** The App Store link with the network put before its campaign. */
export function withSocialSource(href: string, source: SocialSource): string {
  const url = new URL(href);
  const campaign = url.searchParams.get('ct');
  if (campaign === null || SOURCES.some((s) => campaign.startsWith(`${s}_`))) return href;
  url.searchParams.set('ct', `${source}_${campaign}`);
  return url.href;
}
