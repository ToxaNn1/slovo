import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

import { landingEdition } from '../landing-edition';
import { siteWords } from '../site-words';
import { wordsByLetter } from '../word-index';

/**
 * The sitemap Search Console reads: the landing, every Edition's
 * legal pages, the Word index with its Category and letter pages, and every
 * live Word's page.
 */
export const GET: APIRoute = async ({ site }) => {
  const legal = await getCollection('legal');
  const { words, slugs } = await siteWords();
  const { categories } = await landingEdition();
  const paths = [
    '/',
    ...legal.map((entry) => `/${entry.id}`),
    '/slovo',
    ...categories
      .filter((category) => words.some((word) => word.categoryId === category.id))
      .map((category) => `/slovo/tema/${category.id}`),
    ...wordsByLetter(words).map(({ letter }) => `/slovo/litera/${letter.slug}`),
    ...[...slugs.values()].map((slug) => `/slovo/${slug}`),
  ];
  const urls = paths.map((path) => `  <url><loc>${new URL(path, site).href}</loc></url>`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
