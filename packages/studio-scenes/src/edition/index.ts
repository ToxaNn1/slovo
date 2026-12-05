/*
 * The Edition's video look and how it is measured, read from editions/uk
 * (ADR 0223): its Theme colours, Рупор in every mood and ground, its faces,
 * the sound set, the safe zone of each size, how wide a text is in a face and
 * the easings. Every video, the Studio's and the landing's, draws through it.
 */
export { type Ground, type Palette, PALETTES, RED, THEMES } from './colors';
export { FAMILIES, type FontFile, FONT_FILES, Fonts } from './fonts';
export {
  type Mood,
  type PaintedShape,
  Rupor,
  RUPOR_FRAME,
  ruporHeight,
  ruporShapes,
} from './mascot';
export { SFX, SOUNDS } from './sounds';
export { type Box, type Layout, layout } from './layout';
export {
  type Face,
  type Fit,
  type FitOptions,
  fitRich,
  fitText,
  type MeasuredFace,
  textWidth,
  wrap,
} from './fit';
export { cl, clamp, EASE, eBack, eOut, pop, prog } from './motion';
