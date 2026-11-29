import type { Scenario, Size } from '@slovo/contracts/studio';
import { AbsoluteFill, Html5Audio, Sequence, useCurrentFrame } from 'remotion';

import { layout as layoutOf } from './layout';
import { Fonts, type Palette, PALETTES } from './look';
import { eOut, prog } from './motion';
import { SceneView } from './scenes';
import { SOUNDS } from './sounds';
import {
  bedCue,
  bedVolume,
  FPS,
  musicCue,
  musicVolume,
  type SceneSpan,
  sceneOpacity,
  sceneSpans,
  soundCues,
} from './timeline';

/** What the composition of a Scenario is rendered with, on the player and on the server alike. A type, not an interface: Remotion takes props as a `Record<string, unknown>`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- Remotion takes props as a Record
export type ScenarioCompositionProps = {
  readonly scenario: Scenario;
  readonly size: Size;
  /**
   * Where the Scenario's music track plays from: the caller resolves its
   * `music.trackId` to a URL. Without it the video plays no music.
   */
  readonly musicSrc?: string;
};

/** One scene inside its Sequence: faded and lifted in, faded out, as the prototype of #2238 cut them. */
function SceneFrame({
  span,
  last,
  size,
  pal,
}: {
  span: SceneSpan;
  last: boolean;
  size: Size;
  pal: Palette;
}) {
  const frame = useCurrentFrame();
  const layout = layoutOf(size);
  const t = Math.min(frame, span.frames) / FPS;
  const lift = span.scene.type === 'end' ? 1 : eOut(prog(t, 0, 0.3));
  return (
    <AbsoluteFill
      style={{
        opacity: sceneOpacity({ frame, frames: span.frames, type: span.scene.type, last }),
        transform: `translateY(${String((1 - lift) * 50 * layout.unit)}px)`,
      }}
    >
      <SceneView scene={span.scene} t={t} d={span.frames / FPS} layout={layout} pal={pal} />
    </AbsoluteFill>
  );
}

/**
 * The video of a Scenario in one of four sizes: its scenes in order, each
 * for its own duration with Рупор's emotion, the scenes' sound effects, and
 * the sound bed or the chosen music track trimmed from–to at its own volume.
 */
export function ScenarioComposition({ scenario, size, musicSrc }: ScenarioCompositionProps) {
  const pal = PALETTES[scenario.theme];
  const spans = sceneSpans(scenario);
  const bed = bedCue(scenario);
  const music = musicCue(scenario);
  return (
    <AbsoluteFill style={{ background: pal.bg, overflow: 'hidden' }}>
      <Fonts />
      {spans.map((span, index) => (
        <Sequence
          key={index}
          from={span.from}
          durationInFrames={span.frames}
          name={span.scene.type}
        >
          <SceneFrame span={span} last={index === spans.length - 1} size={size} pal={pal} />
        </Sequence>
      ))}
      {soundCues(scenario).map((cue, index) => (
        <Sequence key={`sound-${String(index)}`} from={cue.at} name={cue.sound} layout="none">
          <Html5Audio src={SOUNDS[cue.sound]} volume={cue.volume} />
        </Sequence>
      ))}
      {bed && (
        <Sequence durationInFrames={bed.frames} name="bed" layout="none">
          <Html5Audio src={SOUNDS[bed.sound]} loop volume={(frame) => bedVolume(frame, bed)} />
        </Sequence>
      )}
      {music && musicSrc !== undefined && (
        <Sequence durationInFrames={music.frames} name="music" layout="none">
          <Html5Audio
            src={musicSrc}
            trimBefore={music.startFrom}
            durationInFrames={music.frames}
            volume={(frame) => musicVolume(frame, music)}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  );
}
