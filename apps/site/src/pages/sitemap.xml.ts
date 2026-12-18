import type { APIRoute } from 'astro';

import { builtOn, sitemapIndex } from '../sitemap';

/**
 * The sitemap index Search Console and robots.txt name: the site's pages and
 * the Word pages in two sitemaps, so its coverage report reads by group.
 */
export const GET: APIRoute = ({ site }) => {
  const body = sitemapIndex(
    ['/sitemap-pages.xml', '/sitemap-words.xml'].map((path) => new URL(path, site).href),
    builtOn(new Date()),
  );
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
