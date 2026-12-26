/**
 * Every type role of the design, joined from `base.ts` (the roles several
 * areas share) and each area's file, and the one way text is set in a role:
 * `typeStyle` for its family, weight, size and tracking, `roleTextSize` for
 * how it follows the phone's text size, and the measures for text that
 * scales a role itself.
 */

import { baseTypeRoles, textSizeSteps, type DesignTokens, type Headword } from './base';
import { chromeTypeRoles } from './chrome';
import { feedTypeRoles } from './feed';
import { entryTypeRoles } from './entry';
import { gameTypeRoles } from './game';
import { profileTypeRoles } from './profile';
import { onboardingTypeRoles } from './onboarding';
import { settingsTypeRoles } from './settings';
import { shareTypeRoles } from './share';
import { fontScaleCap } from './type-role';

export const typeRoles = {
  ...baseTypeRoles,
  ...chromeTypeRoles,
  ...feedTypeRoles,
  ...entryTypeRoles,
  ...gameTypeRoles,
  ...profileTypeRoles,
  ...onboardingTypeRoles,
  ...settingsTypeRoles,
  ...shareTypeRoles,
};

export type TypeRole = keyof typeof typeRoles;

/**
 * How far above the baseline the word family's tallest capital mark rises
 * (Ї; Й's breve is just below), and how far its descent falls, in em.
 * Measured in Unbounded Black.
 */
const WORD_CAPITAL_MARK_TOP = 1.01;
const WORD_DESCENT = 0.245;
/** The word family's ascent in em (Unbounded's hhea and typo ascender, 995 of 1000). */
const WORD_ASCENT = 0.995;

/**
 * How far iOS draws a word role's line above where the boards' CSS draws it.
 * CSS centres the font's ascent and descent in a line set tighter than the
 * font; iOS lays it from the line's foot, keeping the whole descent there, so
 * the glyphs ride half the difference high: «ВИПРАВЛЕННЯ» sat a point and a
 * third over the middle of the corner tiles beside it. A text that must sit
 * level with something beside it moves down by this much on iOS.
 */
export function tightLineDrop(name: TypeRole): number {
  const { family, size, lineHeight } = typeRoles[name];
  if (family !== 'word') return 0;
  const drop = ((WORD_ASCENT + WORD_DESCENT) * size - lineHeight) / 2;
  return drop > 0 ? Math.round(drop * 100) / 100 : 0;
}

/** The size a type role is drawn at: its font size and line height. */
export interface DrawnSize {
  readonly fontSize: number;
  readonly lineHeight: number;
}

/**
 * The room a word role needs above its line for a capital Й or Ї, drawn at
 * `drawn`, the role's own size unless given. iOS cuts a line set tighter
 * than the font from the top and keeps the descent at the bottom, so a breve
 * or dots over a capital fall outside the text's box and are clipped:
 * «МОВНИЙ» showed «МОВНИИ». Any word role can start with a capital, so each
 * one set tighter than the font gets the room, capitalised or not.
 */
export function capitalMarkRoom(name: TypeRole, drawn: DrawnSize = roleSize(name)): number {
  if (typeRoles[name].family !== 'word') return 0;
  return Math.max(
    0,
    Math.ceil((WORD_CAPITAL_MARK_TOP + WORD_DESCENT) * drawn.fontSize - drawn.lineHeight),
  );
}

/**
 * The top padding that holds a word role's capital marks, drawn at `drawn`,
 * and the top margin that pulls the line back to where the board sets it.
 */
export function capitalMarkStyle(name: TypeRole, drawn: DrawnSize = roleSize(name)) {
  const room = capitalMarkRoom(name, drawn);
  return room > 0 ? { paddingTop: room, marginTop: -room } : {};
}

/**
 * A type role drawn at `fontSize`, for text that scales a role itself: the
 * line height keeps its share of the size, and the capital marks get the
 * room they need at that size.
 */
export function roleAt(name: TypeRole, fontSize: number) {
  const { size, lineHeight } = typeRoles[name];
  const drawn = { fontSize, lineHeight: (lineHeight * fontSize) / size };
  return { ...drawn, ...capitalMarkStyle(name, drawn) };
}

/**
 * The text style of a type role in the given tokens' families. A word role
 * set tighter than the font carries `capitalMarkStyle`, so the marks draw
 * whole and the line stays where the board sets it. A component that sets
 * its own top margin on such a role adds the room's negative to it.
 */
export function typeStyle(name: TypeRole, tokens: Pick<DesignTokens, 'fontFamilies'>) {
  const { family, size, weight, lineHeight, letterSpacing, textTransform } = typeRoles[name];
  return {
    fontFamily: tokens.fontFamilies[family],
    fontSize: size,
    fontWeight: weight,
    lineHeight,
    letterSpacing,
    textTransform,
    ...capitalMarkStyle(name),
  };
}

/** The family and weight a Word Font lays over a type role's style; nothing for the default font. */
export function headwordFace({ family, weight }: Headword) {
  return {
    ...(family === undefined ? {} : { fontFamily: family }),
    ...(weight === undefined ? {} : { fontWeight: weight }),
  };
}

/**
 * The text style of a type role set as an Entry's own headword where it is
 * the display title (CONTEXT.md, Word Font): the role's style in the Word
 * Font in effect, scaled and tracked as that font asks. In the default font
 * it is the role's own style.
 */
export function headwordStyle(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies' | 'headword'>,
) {
  const { family, size, weight, lineHeight, letterSpacing, textTransform } = typeRoles[name];
  const { headword } = tokens;
  const drawn = {
    fontSize: size * headword.sizeScale,
    lineHeight: lineHeight * headword.sizeScale,
  };
  return {
    fontFamily: headword.family ?? tokens.fontFamilies[family],
    ...drawn,
    fontWeight: headword.weight ?? weight,
    letterSpacing: letterSpacing * headword.trackingScale,
    textTransform,
    ...capitalMarkStyle(name, drawn),
  };
}

/**
 * The props that make a text in a type role follow the phone's text size by
 * the role's rule: grow up to its cap, or keep its size at every text size.
 * Every text set in a role spreads them beside `typeStyle`, so the rule lives
 * in the role alone.
 */
export function roleTextSize(
  name: TypeRole,
): { readonly maxFontSizeMultiplier: number } | { readonly allowFontScaling: false } {
  const rule = typeRoles[name].textSize;
  return rule === 'still'
    ? { allowFontScaling: false }
    : { maxFontSizeMultiplier: fontScaleCap[rule] };
}

/**
 * How much larger the UI family's digits are drawn than the text around them
 * in the word family: Unbounded's capitals stand 786 units tall and Onest's
 * figures 724, so a digit drawn in Onest at 1.085 times the size stands as
 * tall as the capitals beside it.
 */
export const digitFaceScale = 786 / 724;

/**
 * The face of the digits inside text set in the word family: the UI family,
 * whose «0» is a narrow oval, where the word family's «0» reads as the letter
 * «О» (owner's answer of 29.11). At `fontSize` it is drawn
 * `digitFaceScale` times larger. Empty when both slots name one family, or
 * the text is not in the word family.
 */
export function digitFace(
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  around: { readonly fontFamily?: string | undefined; readonly fontSize?: number | undefined },
) {
  const { word, ui } = tokens.fontFamilies;
  if (ui === undefined || word === ui || around.fontFamily !== word) return undefined;
  return {
    fontFamily: ui,
    ...(around.fontSize === undefined ? {} : { fontSize: around.fontSize * digitFaceScale }),
  };
}

/** A type role's size and line height alone, for text that scales them itself. */
export function roleSize(name: TypeRole): DrawnSize {
  const { size, lineHeight } = typeRoles[name];
  return { fontSize: size, lineHeight };
}

/**
 * The one fixed type scale of the cards' titles at M, «Як у системі»,
 * largest first. A title starts at its role's step and, when its
 * widest word or its lines do not fit, takes the next lower step, never a size
 * between two. At a larger in-app text size, or in the compact layout, every
 * step grows or shrinks by the same factor as the Lemma.
 */
export const titleScale = [50, 44, 40, 36, 32, 28, 26, 24, 22, 20] as const;

/**
 * A card title's start size at the Lemma's size: its role's size at M, grown
 * or shrunk as the Lemma is from its own, so every title keeps its step of
 * `titleScale` at every text size.
 */
export function titleSize(name: TypeRole, lemma: DrawnSize): DrawnSize {
  const factor = lemma.fontSize / textSizeSteps.system.lemma;
  const { size, lineHeight } = typeRoles[name];
  return { fontSize: size * factor, lineHeight: lineHeight * factor };
}
