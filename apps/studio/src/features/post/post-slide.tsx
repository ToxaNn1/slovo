import { Thumbnail } from '@remotion/player';
import { POST_SLIDE } from '@slovo/contracts/studio';
import { WordPost, type WordPostProps } from '@slovo/studio-scenes';

import type { SlidePreview } from './post-page';

/** The slide's props as a plain record, the shape Remotion's thumbnail takes. */
type ThumbProps = Record<string, unknown> & WordPostProps;

function SlideComposition(props: ThumbProps) {
  return <WordPost {...props} />;
}

/** One slide of the carousel, drawn by the same `WordPost` the server renders to PNG. */
export const ThumbSlide: SlidePreview = ({ slide }) => {
  const inputProps: ThumbProps = { ...slide };
  return (
    <Thumbnail
      component={SlideComposition}
      inputProps={inputProps}
      compositionWidth={POST_SLIDE.width}
      compositionHeight={POST_SLIDE.height}
      durationInFrames={1}
      fps={30}
      frameToDisplay={0}
      style={{
        width: '100%',
        aspectRatio: `${String(POST_SLIDE.width)} / ${String(POST_SLIDE.height)}`,
      }}
    />
  );
};
