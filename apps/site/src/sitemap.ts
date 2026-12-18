/** One address of a sitemap, with the day it last changed when that is known. */
export interface SitemapUrl {
  loc: string;
  lastmod?: string;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

const lastmodTag = (lastmod: string | undefined) =>
  lastmod === undefined ? '' : `<lastmod>${lastmod}</lastmod>`;

/** A sitemap of the addresses. */
export function urlSet(urls: readonly SitemapUrl[]): string {
  const rows = urls.map(
    ({ loc, lastmod }) => `  <url><loc>${loc}</loc>${lastmodTag(lastmod)}</url>`,
  );
  return `${XML_HEAD}\n<urlset xmlns="${NS}">\n${rows.join('\n')}\n</urlset>\n`;
}

/** The sitemap index Search Console reads: each sitemap, changed on the day of the build. */
export function sitemapIndex(sitemaps: readonly string[], lastmod: string): string {
  const rows = sitemaps.map(
    (loc) => `  <sitemap><loc>${loc}</loc>${lastmodTag(lastmod)}</sitemap>`,
  );
  return `${XML_HEAD}\n<sitemapindex xmlns="${NS}">\n${rows.join('\n')}\n</sitemapindex>\n`;
}

const kyivDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The date in Kyiv of `now`, as a sitemap writes it: 2026-12-16. */
export function builtOn(now: Date): string {
  return kyivDate.format(now);
}
