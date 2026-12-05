import type { Correction } from '@slovo/contracts';
import { parseStandardExample } from '@slovo/contracts';

import type { TextComparison } from '../../text/text-comparison';

/** A Correction's main standard equivalent, the Distractor a Round asking about another Correction may offer. */
export const mainEquivalentOf = (correction: Correction): string =>
  correction.standardEquivalents[0];

/**
 * A Correction's standard form as its standard example sentence marks it,
 * in the form the sentence needs («підписників», not «підписник»): the
 * parts of a form marked in parts joined with a space («взяти … до уваги» as
 * «взяти до уваги»), its first letter in lower case only where it opens the
 * sentence. The main standard equivalent when the marks are broken, which
 * the content schema refuses.
 */
export function standardFormOf(
  correction: Correction,
  comparison: Pick<TextComparison, 'lowerCase'>,
): string {
  const parsed = parseStandardExample(correction.examplePair.standard);
  if (parsed.kind === 'broken') return mainEquivalentOf(correction);
  const form = parsed.segments
    .filter(({ kind }) => kind === 'standardForm')
    .map(({ text }) => text)
    .join(' ');
  return parsed.segments[0]?.kind === 'standardForm'
    ? comparison.lowerCase(form.charAt(0)) + form.slice(1)
    : form;
}
