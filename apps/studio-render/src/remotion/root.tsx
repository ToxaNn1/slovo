import { normScenario } from '@slovo/contracts/studio';
import {
  durationInFrames,
  FPS,
  FRAME_SIZES,
  ScenarioComposition,
  type ScenarioCompositionProps,
} from '@slovo/studio-scenes';
import { Composition, registerRoot } from 'remotion';

import { COMPOSITION_ID } from './composition-id';

const defaultProps: ScenarioCompositionProps = {
  scenario: normScenario({ scenes: [{ type: 'end', dur: 3 }] }),
  size: '9:16',
};

/** The Remotion root the service bundles: the Scenario composition, sized and timed by its props. */
function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={ScenarioComposition}
      fps={FPS}
      durationInFrames={durationInFrames(defaultProps.scenario)}
      {...FRAME_SIZES[defaultProps.size]}
      defaultProps={defaultProps}
      calculateMetadata={({ props }: { props: ScenarioCompositionProps }) => ({
        durationInFrames: durationInFrames(props.scenario),
        ...FRAME_SIZES[props.size],
      })}
    />
  );
}

registerRoot(Root);
