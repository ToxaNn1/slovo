import {
  DEFAULT_OVERLAY,
  POST_SLIDE,
  normScenario,
  type Overlay,
  type Size,
  type Source,
} from '@slovo/contracts/studio';
import {
  durationInFrames,
  FPS,
  FRAME_SIZES,
  OverlayComposition,
  overlayDurationInFrames,
  ScenarioComposition,
  WordPost,
  type WordPostProps,
} from '@slovo/studio-scenes';
import { Composition, registerRoot, Still } from 'remotion';

import { FreestyleRootComposition } from '../freestyle/freestyle-root';
import { COMPOSITION_ID, OVERLAY_COMPOSITION_ID, POST_COMPOSITION_ID } from './composition-id';

/** The compositions' props as plain records, the shape Remotion takes. */
type ScenarioProps = Record<string, unknown> & {
  scenario: ReturnType<typeof normScenario>;
  size: Size;
};
type OverlayProps = Record<string, unknown> & {
  sourceUrl: string;
  source: Pick<Source, 'seconds' | 'width' | 'height'>;
  overlay: Overlay;
  size: Size;
};

type PostProps = Record<string, unknown> & WordPostProps;

const postProps: PostProps = { slide: 'cover', title: 'Слова, яких тобі бракувало.' };

const scenarioProps: ScenarioProps = {
  scenario: normScenario({ scenes: [{ type: 'end', dur: 3 }] }),
  size: '9:16',
};
const overlayProps: OverlayProps = {
  sourceUrl: '',
  source: { seconds: 3, width: 1080, height: 1920 },
  overlay: DEFAULT_OVERLAY,
  size: '9:16',
};

/** The Remotion root the service bundles: a Scenario, an uploaded video with our overlay, a free-style video, a «Пост» slide. */
function Root() {
  return (
    <>
      <Composition
        id={COMPOSITION_ID}
        component={(props: ScenarioProps) => <ScenarioComposition {...props} />}
        fps={FPS}
        durationInFrames={durationInFrames(scenarioProps.scenario)}
        {...FRAME_SIZES[scenarioProps.size]}
        defaultProps={scenarioProps}
        calculateMetadata={({ props }: { props: ScenarioProps }) => ({
          durationInFrames: durationInFrames(props.scenario),
          ...FRAME_SIZES[props.size],
        })}
      />
      <Composition
        id={OVERLAY_COMPOSITION_ID}
        component={(props: OverlayProps) => <OverlayComposition {...props} />}
        fps={FPS}
        durationInFrames={overlayDurationInFrames(overlayProps.source, overlayProps.overlay)}
        {...FRAME_SIZES[overlayProps.size]}
        defaultProps={overlayProps}
        calculateMetadata={({ props }: { props: OverlayProps }) => ({
          durationInFrames: overlayDurationInFrames(props.source, props.overlay),
          ...FRAME_SIZES[props.size],
        })}
      />
      <FreestyleRootComposition />
      <Still
        id={POST_COMPOSITION_ID}
        component={(props: PostProps) => <WordPost {...props} />}
        {...POST_SLIDE}
        defaultProps={postProps}
      />
    </>
  );
}

registerRoot(Root);
