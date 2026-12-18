import { STRESS_MARK, renderStress, type Word } from '@slovo/contracts';

/** What a Word page's title is told apart by. */
type Titled = Pick<Word, 'id' | 'lemma'>;

const plain = (lemma: string) => lemma.replaceAll(STRESS_MARK, '').toLowerCase().trim();

/**
 * Each Word page's title, without the site's name: the Lemma and what the page
 * answers. Words that share a Lemma add, in brackets, the first of their
 * qualifiers (say the Category, then the part of speech) that differs between
 * them all, else their number in id order, so no two pages share a title.
 * Built in one pass over the Words, for every page at once.
 */
export function wordTitles<T extends Titled>(
  words: readonly T[],
  qualifiers: (word: T) => readonly string[],
): Map<string, string> {
  const byLemma = new Map<string, T[]>();
  for (const word of words) {
    const key = plain(word.lemma);
    const group = byLemma.get(key);
    if (group === undefined) byLemma.set(key, [word]);
    else group.push(word);
  }
  const titles = new Map<string, string>();
  const title = (word: T, qualifier?: string) =>
    `${word.lemma}${qualifier === undefined ? '' : ` (${qualifier})`} — що означає слово`;
  for (const group of byLemma.values()) {
    const [only] = group;
    if (group.length === 1 && only !== undefined) {
      titles.set(only.id, title(only));
      continue;
    }
    const sets = group.map(qualifiers);
    const kinds = Math.min(...sets.map((set) => set.length));
    const telling = Array.from({ length: kinds }, (_, k) => k).find(
      (k) => new Set(sets.map((set) => set[k])).size === group.length,
    );
    if (telling !== undefined) {
      group.forEach((word, at) => titles.set(word.id, title(word, sets[at]?.[telling])));
    } else {
      [...group]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .forEach((word, at) => titles.set(word.id, title(word, String(at + 1))));
    }
  }
  return titles;
}

interface ListItem {
  '@type': 'ListItem';
  position: number;
  name: string;
  item: string;
}

interface WordGraph {
  '@context': 'https://schema.org';
  '@graph': [
    {
      '@type': 'DefinedTerm';
      '@id': string;
      name: string;
      alternateName?: string;
      description: string;
      url: string;
      inLanguage: 'uk';
      inDefinedTermSet: {
        '@type': 'DefinedTermSet';
        '@id': string;
        name: string;
        url: string;
        inLanguage: 'uk';
      };
    },
    { '@type': 'BreadcrumbList'; itemListElement: ListItem[] },
  ];
}

/**
 * A Word page's JSON-LD: the Word as a DefinedTerm of SLOVO's dictionary at
 * /slovo, its stressed form as the alternate name, and the page's breadcrumb
 * trail through the dictionary and the Word's theme.
 */
export function wordStructuredData({
  word,
  slug,
  category,
  site,
}: {
  word: Pick<Word, 'lemma' | 'stress' | 'primaryDefinition'>;
  slug: string;
  category: { id: string; displayName: string } | undefined;
  site: URL;
}): WordGraph {
  const at = (path: string) => new URL(path, site).href;
  const url = at(`/slovo/${slug}`);
  const dictionary = at('/slovo');
  const stressed = renderStress(word);
  const trail: Omit<ListItem, '@type' | 'position'>[] = [
    { name: 'SLOVO', item: at('/') },
    { name: 'Слова', item: dictionary },
    ...(category === undefined
      ? []
      : [{ name: category.displayName, item: at(`/slovo/tema/${category.id}`) }]),
    { name: word.lemma, item: url },
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'DefinedTerm',
        '@id': `${url}#term`,
        name: word.lemma,
        ...(stressed === word.lemma ? {} : { alternateName: stressed }),
        description: word.primaryDefinition,
        url,
        inLanguage: 'uk',
        inDefinedTermSet: {
          '@type': 'DefinedTermSet',
          '@id': `${dictionary}#dictionary`,
          name: 'SLOVO: словник рідкісних українських слів',
          url: dictionary,
          inLanguage: 'uk',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          ...item,
        })),
      },
    ],
  };
}
