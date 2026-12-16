import type { APIRoute } from 'astro';

import { urlSet } from '../sitemap';
import { siteWords } from '../site-words';

/** Every live Word's page. A Word carries no date of its last change, so none is given. */
export const GET: APIRoute = async ({ site }) => {
  const { slugs } = await siteWords();
  const body = urlSet(
    [...slugs.values()].map((slug) => ({ loc: new URL(`/slovo/${slug}`, site).href })),
  );
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
