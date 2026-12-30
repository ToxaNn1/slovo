import { View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { BrandFonts } from '../providers/TokensProvider';
import { Poster } from './Poster';
import { PosterDefinition } from './ShareCard';

/** A screen's size in points. */
export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

/**
 * A Word as a wallpaper of this phone's screen (board 15 Б): the `Poster` of
 * its Share Card, with the clock's place left empty above it and the
 * lock-screen buttons' below. A long Definition shrinks until it is whole.
 */
export function WallpaperCard({
  overline,
  lemma,
  grammar,
  definition,
  label,
  width,
  height,
  meaningShown = true,
  onSettled,
}: {
  /** The chip over the Word, such as its Category; none when undefined. */
  overline?: string | undefined;
  lemma: string;
  grammar: string;
  definition: string;
  /** What VoiceOver reads of the picture. */
  label: string;
  width: number;
  height: number;
  /** False leaves the Definition's place empty, where something over the picture would cut it. */
  meaningShown?: boolean;
  /** Runs once the card is drawn at its final size. */
  onSettled?: (() => void) | undefined;
}) {
  const { strings } = useEdition();
  return (
    <BrandFonts>
      <Poster
        // Another Word is measured afresh.
        key={`${lemma}|${definition}`}
        testID="wallpaper-card"
        label={label}
        format="wallpaper"
        width={width}
        height={height}
        chip={overline}
        meta={grammar}
        headline={lemma}
        watermark={strings.splash.wordmark}
        onSettled={onSettled}
      >
        {(text) => (
          <View testID="wallpaper-card-meaning" style={{ opacity: meaningShown ? 1 : 0 }}>
            <PosterDefinition value={definition} text={text} format="wallpaper" />
          </View>
        )}
      </Poster>
    </BrandFonts>
  );
}
