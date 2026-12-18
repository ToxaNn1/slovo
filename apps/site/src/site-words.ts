import type { SynonymRow, Word } from '@slovo/contracts';
import { getCollection } from 'astro:content';

import { sitePath } from './site-path';
import { slugsById } from './slug';
import { alphabetical } from './word-index';

/** The live Words the content sync read (see content.config.ts), in id order, with their page slugs. */
export interface SiteWords {
  words: Word[];
  slugs: ReadonlyMap<string, string>;
  /** The address of a live Word's page under the site's base, e.g. `/slovo/krakeliur`. */
  pathOf: (word: Pick<Word, 'id'>) => string;
  /** The same Words in the index's alphabetical order. */
  alphabetical: readonly Word[];
}

let built: Promise<SiteWords> | undefined;

/**
 * The live Words, read and ordered once per build: every Word page needs them,
 * and with thousands of Words doing it per page outgrows the host's build time.
 * The dev server reads them again on every request, so an edited snapshot shows.
 */
export function siteWords(): Promise<SiteWords> {
  if (import.meta.env.DEV) return readSiteWords();
  built ??= readSiteWords();
  return built;
}

async function readSiteWords(): Promise<SiteWords> {
  const words = (await getCollection('words'))
    .map((entry) => entry.data)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const slugs = slugsById(words);
  const pathOf = ({ id }: Pick<Word, 'id'>) => {
    const slug = slugs.get(id);
    if (slug === undefined) throw new Error(`No live Word "${id}" has a page.`);
    return wordPagePath(slug);
  };
  return { words, slugs, pathOf, alphabetical: alphabetical(words) };
}

let rows: Promise<SynonymRow[]> | undefined;

/**
 * The live Synonym Rows, read once per build like the Words, so every Word
 * page shares one list and the index built over it.
 */
export function siteSynonymRows(): Promise<SynonymRow[]> {
  const read = async () => (await getCollection('synonymRows')).map((entry) => entry.data);
  if (import.meta.env.DEV) return read();
  rows ??= read();
  return rows;
}

/** The address of a Word page by its slug. */
export function wordPagePath(slug: string): string {
  return sitePath(`slovo/${slug}`);
}
