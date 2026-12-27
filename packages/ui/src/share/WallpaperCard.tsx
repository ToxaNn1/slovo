import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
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
  /** Runs once the card is drawn at its final size. */
  onSettled?: (() => void) | undefined;
}) {
  const { headword } = useTokens();
  const { strings } = useEdition();
  return (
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
      font={headword}
      watermark={strings.splash.wordmark}
      onSettled={onSettled}
    >
      {(text) => <PosterDefinition value={definition} text={text} format="wallpaper" />}
    </Poster>
  );
}
