import type { Correction } from '@slovo/contracts';
import { parseStandardExample } from '@slovo/contracts';

import type { TextComparison } from '../../text/text-comparison';

/** A Correction's main standard equivalent, the Distractor a Round asking about another Correction may offer. */
export const mainEquivalentOf = (correction: Correction): string =>
  correction.standardEquivalents[0];

/**
 * Whether a form opens a sentence after the text before it: nothing but
 * spaces, dashes, quotation marks or brackets, or a sentence ended by «.», «!»,
 * «?» or «…» and those.
 */
const opensSentenceAfter = (before: string): boolean =>
  /(?:^|[.!?…])[\s\p{Pd}\p{Pi}\p{Pf}\p{Ps}\p{Pe}"']*$/u.test(before);

/**
 * A Correction's standard form as its standard example sentence marks it,
 * in the form the sentence needs («підписників», not «підписник»): the
 * parts of a form marked in parts joined with a space («взяти … до уваги» as
 * «взяти до уваги»), its first letter in lower case only where it opens a
 * sentence (see `opensSentenceAfter`). The main standard equivalent when the
 * marks are broken, which the content schema refuses.
 */
export function standardFormOf(
  correction: Correction,
  comparison: Pick<TextComparison, 'lowerCase'>,
): string {
  const parsed = parseStandardExample(correction.examplePair.standard);
  if (parsed.kind === 'broken') return mainEquivalentOf(correction);
  const firstMarked = parsed.segments.findIndex(({ kind }) => kind === 'standardForm');
  const before = parsed.segments
    .slice(0, firstMarked)
    .map(({ text }) => text)
    .join('');
  const form = parsed.segments
    .filter(({ kind }) => kind === 'standardForm')
    .map(({ text }) => text)
    .join(' ');
  return opensSentenceAfter(before) ? comparison.lowerCase(form.charAt(0)) + form.slice(1) : form;
}

/**
 * The option with its first letter in the case of the right option's, so no
 * option of a pick differs from the right one by it: in upper case after a
 * right option opening with a capital, else in lower case.
 */
export function inCaseOf(
  right: string,
  option: string,
  comparison: Pick<TextComparison, 'lowerCase' | 'upperCase'>,
): string {
  const first = right.charAt(0);
  const toCase =
    comparison.lowerCase(first) === first ? comparison.lowerCase : comparison.upperCase;
  return toCase(option.charAt(0)) + option.slice(1);
}
