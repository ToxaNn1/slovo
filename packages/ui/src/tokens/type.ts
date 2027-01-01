/**
 * Every type role of the design, joined from `base.ts` (the roles several
 * areas share) and each area's file, and the one way text is set in a role:
 * `typeStyle` for its family, weight, size and tracking, `roleTextSize` for
 * how it follows the phone's text size, and the measures for text that
 * scales a role itself.
 */

import { baseTypeRoles, textSizeSteps, type DesignTokens, type FontFamily } from './base';
import { chromeTypeRoles } from './chrome';
import { feedTypeRoles } from './feed';
import { entryTypeRoles } from './entry';
import { gameTypeRoles } from './game';
import { profileTypeRoles } from './profile';
import { onboardingTypeRoles } from './onboarding';
import { settingsTypeRoles } from './settings';
import { shareTypeRoles } from './share';
import { fontScaleCap, type TypeRoleSpec } from './type-role';
import { drawnOn, platformDrawing, type DrawnOn } from './platform';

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
 * How far above the baseline the word family's tallest mark rises (the Stress
 * mark over «ї»; a capital Ї reaches 1.01), and how far its descent falls, in
 * em. Measured in Unbounded Black.
 */
const WORD_CAPITAL_MARK_TOP = 1.08;
const WORD_DESCENT = 0.245;
/**
 * The same two for the files of a Word Font, whichever is chosen: the highest
 * is the Stress mark over a capital «Ї», the deepest the «р» of `PlaypenSansWord-ExtraBold`.
 */
const FILES_CAPITAL_MARK_TOP = 1.4;
const FILES_DESCENT = 0.302;
/** How high the Stress mark over a small letter rises in those files: over the dots of «ї» in Literata. */
const FILES_STRESS_TOP = 1.19;
/**
 * The same for the UI family, over a small letter with the Stress mark or a capital «Й»: Onest's
 * own, then the highest of the files of a Word Font (`PlaypenSansText-SemiBold`), and the
 * descent every one of them keeps in its line box.
 */
const UI_MARK_TOP = 0.975;
const UI_FILES_MARK_TOP = 1.07;
const UI_DESCENT = 0.305;
/** The word family's ascent in em (Unbounded's hhea and typo ascender, 995 of 1000). */
const WORD_ASCENT = 0.995;
/** The UI family's ascent in em, the same in the files of a Word Font. */
const UI_ASCENT = 0.97;

/**
 * How far iOS draws a word role's line above where the boards' CSS draws it.
 * CSS centres the font's ascent and descent in a line set tighter than the
 * font; iOS lays it from the line's foot, keeping the whole descent there, so
 * the glyphs ride half the difference high: «ВИПРАВЛЕННЯ» sat a point and a
 * third over the middle of the corner tiles beside it. A text that must sit
 * level with something beside it moves down by this much. The files of a
 * Word Font are made with Unbounded's line box, so it holds in every one.
 * Android centres the line as CSS does (`platformDrawing`), so there the drop is 0.
 */
export function tightLineDrop(name: TypeRole, on: DrawnOn = drawnOn): number {
  const { family, size, lineHeight } = typeRoles[name];
  if (family !== 'word' || platformDrawing(on).tightLine === 'centred') return 0;
  const drop = ((WORD_ASCENT + WORD_DESCENT) * size - lineHeight) / 2;
  return drop > 0 ? Math.round(drop * 100) / 100 : 0;
}

/** The size a type role is drawn at: its font size and line height. */
export interface DrawnSize {
  readonly fontSize: number;
  readonly lineHeight: number;
}

/** How tall the letters of the family a role is drawn in stand with their marks, descent included, in em. */
function letterBox(name: TypeRole, { word, ui }: DesignTokens['fontFamilies']): number {
  if (typeRoles[name].family === 'ui')
    return (typeof ui === 'object' ? UI_FILES_MARK_TOP : UI_MARK_TOP) + UI_DESCENT;
  return typeof word === 'object'
    ? FILES_CAPITAL_MARK_TOP + FILES_DESCENT
    : WORD_CAPITAL_MARK_TOP + WORD_DESCENT;
}

/**
 * The room a role needs above its line for a capital Й or Ї, drawn at
 * `drawn`, the role's own size unless given. iOS cuts a line set tighter
 * than the font from the top and keeps the descent at the bottom, so a breve
 * or dots over a capital fall outside the text's box and are clipped:
 * «МОВНИЙ» showed «МОВНИИ», and in the notebook font «вт, 29 грудня» on a
 * 15-point line lost the tops of its letters (owner, 29.12). Any role can
 * start with a capital, so each one set tighter than its letters gets the
 * room, capitalised or not.
 */
export function capitalMarkRoom(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  drawn: DrawnSize = roleSize(name),
): number {
  const box = letterBox(name, tokens.fontFamilies);
  return Math.max(0, Math.ceil(box * drawn.fontSize - drawn.lineHeight));
}

/**
 * How far the Stress mark over a small letter of a word role rises above its
 * line, over the dots of «ї» at the highest. The line itself stays where the
 * board sets it, so a text right above a Lemma with its Stress keeps this much
 * more from it, or the mark lies on that text: «ка́їн» in the notebook font
 * covered the question over it (owner, 29.12).
 */
export function stressMarkRise(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  drawn: DrawnSize = roleSize(name),
): number {
  const box =
    typeof tokens.fontFamilies.word === 'object'
      ? FILES_STRESS_TOP + FILES_DESCENT
      : WORD_CAPITAL_MARK_TOP + WORD_DESCENT;
  return Math.max(0, Math.ceil(box * drawn.fontSize - drawn.lineHeight));
}

/**
 * The room a role needs under its line for the tails of «у», «р», «ф», «ц»
 * and «щ», drawn at `drawn`. Android centres a line set tighter than the font,
 * so half of what it lacks comes off the descent, and a text is clipped to its
 * box: «Суржик» lost the foot of its «у». iOS keeps the whole descent in the
 * line and needs none. The room is for the largest the role grows with the
 * phone's text size, and a point over for the pixels Android rounds away:
 * its margin takes it back, so what is over moves nothing.
 */
export function descentRoom(
  name: TypeRole,
  drawn: DrawnSize = roleSize(name),
  on: DrawnOn = drawnOn,
): number {
  if (platformDrawing(on).tightLine !== 'centred') return 0;
  const { family, textSize } = typeRoles[name];
  const box = family === 'word' ? WORD_ASCENT + WORD_DESCENT : UI_ASCENT + UI_DESCENT;
  const cut = (box * drawn.fontSize - drawn.lineHeight) / 2;
  const growth = textSize === 'still' ? 1 : fontScaleCap[textSize];
  return cut > 0 ? Math.ceil(cut * growth) + 1 : 0;
}

/** The bottom padding that holds a role's descent (`descentRoom`), and the bottom margin that takes it back. */
export function descentStyle(name: TypeRole, drawn?: DrawnSize, on: DrawnOn = drawnOn) {
  const room = descentRoom(name, drawn, on);
  return room > 0 ? { paddingBottom: room, marginBottom: -room } : {};
}

/**
 * The top padding that holds a role's capital marks, drawn at `drawn`,
 * and the top margin that pulls the line back to where the board sets it;
 * on Android the same under the line for its descent (`descentStyle`).
 */
export function capitalMarkStyle(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  drawn: DrawnSize = roleSize(name),
  on: DrawnOn = drawnOn,
) {
  const room = capitalMarkRoom(name, tokens, drawn);
  return {
    ...(room > 0 ? { paddingTop: room, marginTop: -room } : {}),
    ...descentStyle(name, drawn, on),
  };
}

/**
 * A type role drawn at `fontSize`, for text that scales a role itself: the
 * line height keeps its share of the size, and the capital marks get the
 * room they need at that size.
 */
export function roleAt(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  fontSize: number,
) {
  const { size, lineHeight } = typeRoles[name];
  const drawn = { fontSize, lineHeight: (lineHeight * fontSize) / size };
  return { ...drawn, ...capitalMarkStyle(name, tokens, drawn) };
}

/**
 * The face a family draws a weight in. A loaded file is one weight, so a Word
 * Font takes the file nearest to the weight asked, the lighter of two as near,
 * and states that file's own weight.
 */
function faceOf(family: FontFamily, weight: TypeRoleSpec['weight']) {
  if (typeof family !== 'object') return { fontFamily: family, fontWeight: weight };
  const away = (file: { readonly weight: string }) =>
    Math.abs(Number(file.weight) - Number(weight));
  const file = family.files.reduce((best, next) => {
    const nearer = away(next) - away(best) || Number(next.weight) - Number(best.weight);
    return nearer < 0 ? next : best;
  });
  return { fontFamily: file.family, fontWeight: file.weight };
}

/** The share of its tracking a type role keeps in the font in effect. */
export function trackingScale(name: TypeRole, tokens: Pick<DesignTokens, 'fontFamilies'>): number {
  const family = tokens.fontFamilies[typeRoles[name].family];
  return typeof family === 'object' ? family.trackingScale : 1;
}

/**
 * The text style of a type role in the given tokens' families. A role
 * set tighter than its letters carries `capitalMarkStyle`, so the marks draw
 * whole and the line stays where the board sets it. A component that sets
 * its own top margin on such a role adds the room's negative to it.
 */
export function typeStyle(
  name: TypeRole,
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  on: DrawnOn = drawnOn,
) {
  const { family, size, weight, lineHeight, letterSpacing, textTransform } = typeRoles[name];
  return {
    ...faceOf(tokens.fontFamilies[family], weight),
    fontSize: size,
    lineHeight,
    letterSpacing: letterSpacing * trackingScale(name, tokens),
    textTransform,
    ...capitalMarkStyle(name, tokens, roleSize(name), on),
  };
}

/**
 * `typeStyle` for a text with a padding of its own over its line, such as a
 * field or a row: that padding already holds the capital marks, so the text
 * takes no room for them, which would move the edge it draws.
 */
export function paddedTypeStyle(name: TypeRole, tokens: Pick<DesignTokens, 'fontFamilies'>) {
  return {
    ...typeStyle(name, tokens),
    paddingTop: undefined,
    marginTop: undefined,
    paddingBottom: undefined,
    marginBottom: undefined,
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
 * `digitFaceScale` times larger. Empty when both slots name one family, the
 * text is not in the word family, or a Word Font draws it: its own «0» is narrow.
 */
export function digitFace(
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  around: { readonly fontFamily?: string | undefined; readonly fontSize?: number | undefined },
) {
  const { word, ui } = tokens.fontFamilies;
  if (typeof ui !== 'string' || word === ui || around.fontFamily !== word) return undefined;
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
