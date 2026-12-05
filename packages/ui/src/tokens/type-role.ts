/**
 * What a type role is: the family slot, weight, size and tracking it sets
 * text in, and how that text follows the phone's text size. The roles
 * themselves sit in `base.ts` and the area files; `typeStyle` and
 * `roleTextSize` in `base.ts` set text in one.
 */

/**
 * How far the largest text sizes of iOS may scale a text
 * (`maxFontSizeMultiplier`): a number, a title, a label or a letter that must
 * keep its box to `number`, running text to `text`, the Daily Crossword's
 * clue, which must fit whole beside a Letter Wheel kept big, to `clue`, and a
 * letter that keeps its size inside a fixed cell to `fixed`, and a number in a
 * small tile to `tile`.
 */
export const fontScaleCap = { number: 1.3, text: 1.5, clue: 1.3, fixed: 1, tile: 1.4 } as const;

/**
 * How a role's text follows the phone's text size: it grows up to one of the
 * caps of `fontScaleCap`, or, `still`, keeps its size at every text size (a
 * word set as a picture, such as the Word card's hero word or a tip's title,
 * and a widget's or a share card's text drawn to scale). Size alone does not
 * decide it: many large titles grow up to a cap.
 */
export type TextSizeRule = keyof typeof fontScaleCap | 'still';

/** A font weight a type role sets; the Edition's families bring these weights. */
export type FontWeight = '400' | '500' | '600' | '700' | '800' | '900';

/** One type role of the design: which family slot it takes and how it sets text. */
export interface TypeRoleSpec {
  readonly family: 'word' | 'ui';
  readonly size: number;
  readonly weight: FontWeight;
  readonly lineHeight: number;
  readonly letterSpacing: number;
  readonly textTransform: 'none' | 'uppercase';
  /** How its text follows the phone's text size. */
  readonly textSize: TextSizeRule;
}

export const role = (
  family: TypeRoleSpec['family'],
  weight: FontWeight,
  size: number,
  lineHeight: number,
  letterSpacing = 0,
  textTransform: TypeRoleSpec['textTransform'] = 'none',
): TypeRoleSpec => ({
  family,
  size,
  weight,
  lineHeight,
  letterSpacing,
  textTransform,
  textSize: 'text',
});

/** A role whose text follows the phone's text size by `rule` in place of the text cap. */
export function withTextSize(rule: TextSizeRule, spec: TypeRoleSpec): TypeRoleSpec {
  return { ...spec, textSize: rule };
}
