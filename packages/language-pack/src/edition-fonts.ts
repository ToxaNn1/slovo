import { readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

import type { EditionConfig, EditionTokens } from '@slovo/contracts';
import { STRESS_MARK } from '@slovo/core';

import type { BuildError } from './build-error';
import { FONTS_DIR, WORD_FONTS_DIR } from './edition-folder';
import { readFont } from './font-file';

/**
 * Why the Edition's fonts can't set its text: the Word of
 * the Day font named in the Edition config, and every file of the word and
 * UI families its tokens name. A font must be among the Edition's fonts, be
 * a font, and have a glyph for every letter of the alphabet, in either case,
 * and for the punctuation a Lemma may hold. The fonts that set a Lemma, the
 * Word of the Day font, the word family and both faces of a Word Font, also
 * need the Stress mark of an Edition that marks Stress, set over every vowel
 * in either case. A family is found by its files' names, which are their
 * PostScript names: `Unbounded-Black.ttf` is of the family `Unbounded`. A Word
 * Font besides the default names each of its files, found among `wordFonts`.
 * Each refusal names every character at fault.
 */
export function editionFontErrors(
  config: EditionConfig,
  tokens: EditionTokens | undefined,
  fonts: readonly string[],
  wordFonts: readonly string[],
): BuildError[] {
  const errors: BuildError[] = [];
  const name = config.wordOfTheDayFont;
  const wordOfTheDayFont = fonts.find((font) => basename(font) === name);
  const refuseWordOfTheDayFont = (message: string) =>
    errors.push({ file: 'edition.json', field: 'wordOfTheDayFont', message });
  if (wordOfTheDayFont === undefined)
    refuseWordOfTheDayFont(`No font file ${name} in ${FONTS_DIR}/`);
  else fontErrors(wordOfTheDayFont, config, true).forEach(refuseWordOfTheDayFont);

  for (const role of ['word', 'ui'] as const) {
    const family = tokens?.fontFamilies?.[role];
    if (family === undefined) continue;
    const refuse = (message: string) =>
      errors.push({ file: 'tokens.json', field: `fontFamilies.${role}`, message });
    const prefix = `${family.replaceAll(' ', '')}-`;
    const files = fonts.filter((font) => basename(font).startsWith(prefix));
    if (files.length === 0) refuse(`No font file of the family ${family} in ${FONTS_DIR}/`);
    for (const file of files) fontErrors(file, config, role === 'word').forEach(refuse);
  }
  (tokens?.wordFonts ?? []).forEach(({ faces }, index) => {
    // The default is the Edition's own families, checked above.
    if (faces === undefined) return;
    for (const role of ['word', 'ui'] as const) {
      const field = `wordFonts.${String(index)}.faces.${role}`;
      const refuse = (message: string) => errors.push({ file: 'tokens.json', field, message });
      for (const { family } of faces[role].files) {
        const file = wordFonts.find((font) => basename(font) === `${family}.ttf`);
        if (file === undefined) refuse(`No font file ${family}.ttf in ${WORD_FONTS_DIR}/`);
        else fontErrors(file, config, true).forEach(refuse);
      }
    }
  });
  return errors;
}

/** Why one font file can't set the Edition's text, as at most one message. */
function fontErrors(
  path: string,
  { locale, languageTraits }: EditionConfig,
  setsLemmas: boolean,
): string[] {
  const folder = basename(dirname(path)) === basename(WORD_FONTS_DIR) ? WORD_FONTS_DIR : FONTS_DIR;
  const shown = `${folder}/${basename(path)}`;
  const font = readFont(readFileSync(path));
  if (font === undefined) return [`${shown} is not a TrueType or OpenType font`];
  const { alphabet, lemmaPunctuation = [], stress } = languageTraits;
  const inBothCases = (letters: readonly string[]) =>
    letters.flatMap((letter) => [letter, letter.toLocaleUpperCase(locale)]);
  const vowels = setsLemmas && stress.marked ? inBothCases(stress.vowels) : [];
  const missing = [...new Set([...inBothCases(alphabet), ...lemmaPunctuation])].filter(
    (characters) => !Array.from(characters).every(font.hasGlyph),
  );
  if (vowels.length > 0 && !font.hasGlyph(STRESS_MARK)) missing.push('the Stress mark (U+0301)');
  if (missing.length > 0) return [`${shown} has no glyph for ${missing.join(', ')}`];
  const off = vowels.filter((vowel) => !font.setsMarkOver(vowel, STRESS_MARK));
  return off.length === 0 ? [] : [`${shown} sets the Stress mark (U+0301) off ${off.join(', ')}`];
}
