import { renderStress } from '@slovo/contracts';
import type { APIRoute } from 'astro';

import { landingEdition } from '../../landing-edition';
import { siteWords } from '../../site-words';
import type { SearchIndex } from '../../word-search';

/**
 * The Word search's index, one static file the dictionary pages fetch on the
 * reader's first touch of the search field: every live Word's Lemma with its Stress marked, page slug
 * and primary Definition, and how the Edition reads a query.
 */
export const GET: APIRoute = async () => {
  const { words, slugs } = await siteWords();
  const { search } = await landingEdition();
  const index: SearchIndex = {
    rules: search,
    words: words.flatMap((word) => {
      const slug = slugs.get(word.id);
      return slug === undefined
        ? []
        : [[renderStress(word), slug, word.primaryDefinition] as const];
    }),
  };
  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
