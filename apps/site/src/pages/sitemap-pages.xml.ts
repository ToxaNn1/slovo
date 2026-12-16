import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

import { landingEdition } from '../landing-edition';
import { builtOn, urlSet } from '../sitemap';
import { siteWords } from '../site-words';
import { wordsByLetter } from '../word-index';

/**
 * The site's pages but the Words': the landing and the Word index, which change
 * with every build (the Word of the Day, the counts), every Edition's legal
 * pages, and the index's Category and letter pages.
 */
export const GET: APIRoute = async ({ site }) => {
  const legal = await getCollection('legal');
  const { words } = await siteWords();
  const { categories } = await landingEdition();
  const today = builtOn(new Date());
  const url = (path: string) => new URL(path, site).href;
  const body = urlSet([
    { loc: url('/'), lastmod: today },
    ...legal.map((entry) => ({ loc: url(`/${entry.id}`) })),
    { loc: url('/slovo'), lastmod: today },
    ...categories
      .filter((category) => words.some((word) => word.categoryId === category.id))
      .map((category) => ({ loc: url(`/slovo/tema/${category.id}`) })),
    ...wordsByLetter(words).map(({ letter }) => ({ loc: url(`/slovo/litera/${letter.slug}`) })),
  ]);
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
