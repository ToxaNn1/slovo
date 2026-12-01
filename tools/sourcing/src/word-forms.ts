/**
 * The verb aspect and the plural-only mark the headword list (dict_uk's tags
 * in LanguageTool's morfologik-ukrainian-lt, `loadHeadwords`) gives a Word's
 * Lemma, for an agent to confirm on a draft: `pnpm content forms`.
 */
import type { Aspect, PartOfSpeech } from '@slovo/contracts';

/** What the dictionary suggests for one Word; a doubt says why the agent decides alone. */
export type FormSuggestion =
  | { readonly aspect: Aspect }
  | { readonly pluralOnly: boolean }
  | { readonly doubt: string }
  | Record<string, never>;

/** The Lemma as the headword list writes it: lower case, no Stress marks, the ASCII apostrophe. */
function headwordOf(lemma: string): string {
  return lemma
    .normalize('NFD')
    .replace(/́/gu, '')
    .normalize('NFC')
    .toLocaleLowerCase('uk')
    .replace(/[ʼ’]/gu, "'");
}

/** The tag sets of each Lemma of the headword list, `<lemma>\t<tags>` per line. */
function tagsByLemma(headwords: string): ReadonlyMap<string, readonly string[][]> {
  const tags = new Map<string, string[][]>();
  for (const line of headwords.split('\n')) {
    const [lemma, tagText] = line.split('\t');
    if (lemma === undefined || tagText === undefined) continue;
    const list = tags.get(lemma);
    const set = tagText.split(':');
    if (list === undefined) tags.set(lemma, [set]);
    else list.push(set);
  }
  return tags;
}

/** The suggester over a headword list, read once. */
export function formSuggester(
  headwords: string,
): (word: { readonly lemma: string; readonly partOfSpeech: PartOfSpeech }) => FormSuggestion {
  const tags = tagsByLemma(headwords);
  return ({ lemma, partOfSpeech }) => {
    if (partOfSpeech !== 'verb' && partOfSpeech !== 'noun') return {};
    const sets = (tags.get(headwordOf(lemma)) ?? []).filter(([pos]) => pos === partOfSpeech);
    if (sets.length === 0) return { doubt: 'Not in the dictionary' };
    if (partOfSpeech === 'verb') {
      const perfective = sets.some((set) => set.includes('perf'));
      const imperfective = sets.some((set) => set.includes('imperf'));
      if (perfective && imperfective) return { aspect: 'both' };
      if (perfective) return { aspect: 'perfective' };
      if (imperfective) return { aspect: 'imperfective' };
      return { doubt: 'The dictionary gives no aspect' };
    }
    const pluralOnly = sets.map((set) => set.includes('ns'));
    if (pluralOnly.every(Boolean)) return { pluralOnly: true };
    if (!pluralOnly.some(Boolean)) return { pluralOnly: false };
    return { doubt: 'The dictionary reads it as plural-only and as having a singular' };
  };
}
