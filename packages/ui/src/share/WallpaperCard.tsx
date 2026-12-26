import { shortenAtBoundary } from '@slovo/core';
import { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Polygon, Rect } from 'react-native-svg';

import { useMascotShown } from '../decor/MascotShown';
import { Mascot } from '../primitives/Mascot';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useSettled } from './useSettled';
import {
  halftone,
  roleAt,
  roleTextSize,
  typeStyle,
  wallpaperDrawing as drawing,
  withAlpha,
} from '../tokens';

/** A screen's size in points. */
export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

/** The meaning's size, the lines it may take and about how many letters fit them, on a screen of this size. */
export function wallpaperMeasure({ width, height }: ScreenSize) {
  const base = width * drawing.base;
  const line = base * drawing.lineHeight;
  const above =
    base * (drawing.headline + drawing.pronunciation * drawing.lineHeight + 2 * drawing.gap);
  const lines = Math.max(
    1,
    Math.floor((height * (drawing.textBottom - drawing.textTop) - above) / line),
  );
  const perLine = (width * (1 - 2 * drawing.side)) / (base * drawing.letterShare);
  // Lines end at a word, so they hold fewer letters than they could.
  return { base, lines, room: Math.floor(lines * perLine * 0.85) };
}

/** The meaning as a wallpaper of this size shows it: shortened at a sentence or a word. */
export function wallpaperMeaning(definition: string, size: ScreenSize): string {
  return shortenAtBoundary(definition, wallpaperMeasure(size).room);
}

/**
 * A Word as a wallpaper of this phone's screen (mock-up 7.3): the Theme's
 * ground under a raster, the first letter big and pale off the right edge,
 * the headword, its pronunciation and meaning below the clock's place, and the
 * slanted accent band at the bottom with Рупор between the two lock-screen
 * buttons. A long meaning ends at a sentence or a word, inside its place.
 * Colours come from the current tokens.
 */
export function WallpaperCard({
  lemma,
  grammar,
  definition,
  label,
  width,
  height,
  onSettled,
}: {
  lemma: string;
  grammar: string;
  definition: string;
  /** What VoiceOver reads of the picture. */
  label: string;
  width: number;
  height: number;
  /** Runs once the card is drawn: its type has one size, so nothing measures it. */
  onSettled?: (() => void) | undefined;
}) {
  useSettled(true, onSettled);
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const { voice } = useEdition();
  const mascotShown = useMascotShown();
  const size = { width, height };
  const { base, lines } = wallpaperMeasure(size);
  const meaning = wallpaperMeaning(definition, size);
  const glyph = /\p{L}/u.exec(lemma.normalize('NFD'))?.[0].normalize('NFC').toLocaleUpperCase();
  const bandHeight = height * drawing.band.height;
  const mascot = base * drawing.mascot.size;
  // The band's edge above the figure's left side, so its cream body stands whole on the band, never on a cream ground.
  const bandEdge = bandHeight * (1 - drawing.band.rise * (0.5 + mascot / width / 2));
  const mascotBottom = Math.min(
    height * drawing.mascot.bottom,
    bandEdge - mascot * drawing.mascot.top,
  );
  return (
    <View
      testID="wallpaper-card"
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[styles.card, { width, height, backgroundColor: colors.background }]}
    >
      <Raster color={withAlpha(colors.ink, drawing.dotAlpha[colorScheme])} />
      {glyph !== undefined && (
        <Text
          testID="wallpaper-card-giant"
          {...roleTextSize('shareGiant')}
          style={[
            styles.absolute,
            typeStyle('shareGiant', tokens),
            {
              right: width * drawing.giant.right,
              top: height * drawing.giant.top,
              ...roleAt('shareGiant', width * drawing.giant.size),
              letterSpacing: drawing.giant.tracking,
              color: withAlpha(colors.accent, drawing.giant.alpha),
            },
          ]}
        >
          {glyph}
        </Text>
      )}
      <View
        style={[
          styles.absolute,
          {
            left: width * drawing.side,
            right: width * drawing.side,
            top: height * drawing.textTop,
            maxHeight: height * (drawing.textBottom - drawing.textTop),
            gap: base * drawing.gap,
          },
        ]}
      >
        <Text
          {...roleTextSize('wallpaperHeadline')}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            typeStyle('wallpaperHeadline', tokens),
            { ...roleAt('wallpaperHeadline', base * drawing.headline), color: colors.ink },
          ]}
        >
          {lemma}
        </Text>
        <Text
          {...roleTextSize('wallpaperLine')}
          numberOfLines={1}
          style={[
            typeStyle('wallpaperLine', tokens),
            {
              ...roleAt('wallpaperLine', base * drawing.pronunciation),
              color: colors.ink,
              opacity: drawing.pronunciationOpacity,
            },
          ]}
        >
          {grammar}
        </Text>
        <Text
          testID="wallpaper-card-meaning"
          {...roleTextSize('wallpaperLine')}
          numberOfLines={lines}
          style={[
            typeStyle('wallpaperLine', tokens),
            { fontSize: base, lineHeight: base * drawing.lineHeight, color: colors.ink },
          ]}
        >
          {meaning}
        </Text>
      </View>
      <Svg
        width={width}
        height={bandHeight}
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        style={[styles.absolute, { left: 0, bottom: 0 }]}
      >
        <Polygon points={`0,${String(drawing.band.rise)} 1,0 1,1 0,1`} fill={colors.accent} />
      </Svg>
      {mascotShown && (
        <View testID="wallpaper-card-mascot" style={[styles.mascot, { bottom: mascotBottom }]}>
          <Mascot state="happy" onRed still width={mascot} />
        </View>
      )}
    </View>
  );
}

/** The halftone raster over the whole wallpaper, at the screen's own scale. */
function Raster({ color }: { color: string }) {
  const id = `wallpaperRaster${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id={id} width={halftone.cell} height={halftone.cell} patternUnits="userSpaceOnUse">
          <Circle cx={halftone.cell / 2} cy={halftone.cell / 2} r={halftone.radius} fill={color} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  absolute: { position: 'absolute' },
  mascot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
