import {
  FRAME_SIZES,
  FPS,
  freestyleDurationInFrames,
  FreestyleComposition,
} from '@slovo/studio-scenes';
import { Composition } from 'remotion';

import { FREESTYLE_COMPOSITION_ID, type FreestyleProps } from './freestyle-piece';

const defaults: FreestyleProps = {
  video: {
    module:
      "function Video({ h, width, height, colors }) { return h('svg', { width, height }, h('rect', { width, height, fill: colors.paper })); }",
    seconds: 5,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'clean',
  },
};

/** The free-style composition the service's root registers: the module draws in the render browser. */
export function FreestyleRootComposition() {
  return (
    <Composition
      id={FREESTYLE_COMPOSITION_ID}
      component={(props: FreestyleProps) => <FreestyleComposition video={props.video} />}
      fps={FPS}
      durationInFrames={freestyleDurationInFrames(defaults.video)}
      {...FRAME_SIZES[defaults.video.size]}
      defaultProps={defaults}
      calculateMetadata={({ props }: { props: FreestyleProps }) => ({
        durationInFrames: freestyleDurationInFrames(props.video),
        ...FRAME_SIZES[props.video.size],
      })}
    />
  );
}
