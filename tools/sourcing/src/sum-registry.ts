/**
 * The headword list of СУМ-11: which Lemmas have an article in the
 * eleven-volume explanatory dictionary. `source:lemmas` keeps only those by
 * default, so a candidate with no explanatory article never costs a goroh
 * request (#2663).
 *
 * Read from the tab file of bakustarver's СУМ-11 dump, one article per line,
 * `<key>\t<article html>`, the key lowercase and unstressed, alternatives
 * joined by `|`. Only the keys are read, as facts ("this word has an
 * article"); the article text is never kept.
 */
import { matchKey } from './text';

/** The key a headword is matched by: stress and apostrophes aside, lowercase, ґ as г (СУМ-11 has no ґ). */
export function sumKey(lemma: string): string {
  return matchKey(lemma.normalize('NFC')).replaceAll('ґ', 'г');
}

/** The match keys of every headword in the tab file; meta lines and prefixes (`авіа…`) left out. */
export function sumHeadwordKeys(tabfile: string): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const line of tabfile.split('\n')) {
    if (line.startsWith('##')) continue;
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    for (const headword of line.slice(0, tab).split('|')) {
      if (headword === '' || headword.includes('…')) continue;
      keys.add(sumKey(headword));
    }
  }
  return keys;
}

/** Whether СУМ-11 has an article for the Lemma. */
export function inSumHeadwords(keys: ReadonlySet<string>, lemma: string): boolean {
  return keys.has(sumKey(lemma));
}
