import type { Scenario, Scene, SceneType, Size } from '@slovo/contracts/studio';

import { cl, eOut, prog } from './motion';

/** Frames per second of every studio video. */
export const FPS = 30;

/** The pixels of each size; 1080 on the short side. */
export const FRAME_SIZES: Readonly<
  Record<Size, { readonly width: number; readonly height: number }>
> = {
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
  '16:9': { width: 1920, height: 1080 },
};

/** The recorded story effects: real sounds under CC0, each one's source in apps/video/SOUNDS.md. */
export const EFFECT_IDS = [
  'applause',
  'bell',
  'birds',
  'bubbles',
  'car',
  'cat',
  'cheer',
  'clock',
  'cloth',
  'cow',
  'creak',
  'crow',
  'crowd',
  'dog',
  'door',
  'door-knock',
  'drip',
  'duck',
  'fire',
  'frog',
  'gasp',
  'glass-break',
  'glass-clink',
  'goose',
  'heartbeat',
  'hen',
  'horse',
  'kiss',
  'laugh',
  'page',
  'paper',
  'phone',
  'rain',
  'rooster',
  'sheep',
  'splash',
  'steps-grass',
  'steps-wood',
  'thunder',
  'wind',
] as const;

/** Our sounds a Scenario can name: the synthesised set copied from apps/video/sounds, then the effects. */
export const SOUND_IDS = [
  'beat',
  'chime',
  'crack',
  'horn',
  'knock-1',
  'knock-2',
  'knock-3',
  'miss',
  'pad',
  'pluck',
  'pop',
  'stamp',
  'swish',
  'whoosh',
  ...EFFECT_IDS,
] as const;
export type SoundId = (typeof SOUND_IDS)[number];

const isSound = (id: string): id is SoundId => (SOUND_IDS as readonly string[]).includes(id);

const framesOf = (seconds: number) => Math.round(seconds * FPS);

/** A scene's frames: at least one. */
const sceneFrames = (scene: Scene) => Math.max(1, framesOf(scene.dur));

/** How many frames the video of a Scenario runs: the sum of its scenes, each at least one frame. */
export function durationInFrames(scenario: Scenario): number {
  return scenario.scenes.reduce((sum, scene) => sum + sceneFrames(scene), 0);
}

/** A scene on the timeline: its first frame and how many frames it runs. */
export interface SceneSpan {
  readonly scene: Scene;
  readonly index: number;
  readonly from: number;
  readonly frames: number;
}

/** The scenes of a Scenario in order, each starting where the one before ends. */
export function sceneSpans(scenario: Scenario): SceneSpan[] {
  let from = 0;
  return scenario.scenes.map((scene, index) => {
    const span = { scene, index, from, frames: sceneFrames(scene) };
    from += span.frames;
    return span;
  });
}

/** A scene fades in over 0.3 s and out over its last 0.22 s; the last scene stays, the end card cuts in. */
export function sceneOpacity({
  frame,
  frames,
  type,
  last,
}: {
  frame: number;
  frames: number;
  type: SceneType;
  last: boolean;
}): number {
  const t = frame / FPS;
  const d = frames / FPS;
  const fadeIn = type === 'end' ? 1 : eOut(prog(t, 0, 0.3));
  const fadeOut = last ? 1 : 1 - prog(t, d - 0.22, 0.22);
  return cl(fadeIn * fadeOut);
}

/** A sound effect on frame `at` of the video. */
export interface SoundCue {
  readonly at: number;
  readonly sound: SoundId;
  readonly volume: number;
}

/** Each type's own beats, in seconds from the scene's start, as the prototype of #2238 mixed them. */
function typeCues(scene: Scene): [number, SoundId, number][] {
  const d = scene.dur;
  switch (scene.type) {
    case 'text':
      return [[0.02, 'whoosh', 0.4]];
    case 'shout':
      return [
        [0.15, 'horn', 0.4],
        [0.75, 'pop', 0.5],
      ];
    case 'tiles':
      return tileLetters(scene.text).map((_, j): [number, SoundId, number] => [
        0.2 + j * 0.09,
        (['knock-1', 'knock-2', 'knock-3'] as const)[j % 3] ?? 'knock-1',
        0.75,
      ]);
    case 'quote':
      return [[0.1, 'pop', 0.45]];
    case 'question':
      return [
        [0.05, 'pop', 0.4],
        ...answers(scene).map((_, j): [number, SoundId, number] => [0.55 + j * 0.28, 'pop', 0.4]),
        [d * 0.62, 'chime', 0.5],
      ];
    case 'meaning':
      return [
        [0.02, 'swish', 0.4],
        [0.55, 'pop', 0.4],
      ];
    case 'stress':
      return [[d * 0.4, 'pluck', 0.5]];
    case 'fix':
      return [
        [d * 0.35, 'miss', 0.55],
        [d * 0.6, 'stamp', 0.55],
      ];
    case 'end':
      return [
        [-0.07, 'swish', 0.45],
        [0.35, 'chime', 0.55],
        [1.0, 'pop', 0.5],
      ];
  }
}

/** The letters a tiles scene lays, spaces dropped; «СЛОВО» when it has none. */
export const tileLetters = (text: string) =>
  Array.from((text || 'СЛОВО').replace(/\s+/g, '').toUpperCase());

/** A question's answers; three dots when it has none. */
export const answers = (scene: Scene) => (scene.options.length ? scene.options : ['…', '…', '…']);

/** The volume of a sound a scene names itself, played at its start. */
const OWN_SOUND = 0.6;

/** Every sound effect of a Scenario: each type's beats and each scene's own sounds, inside the video. */
export function soundCues(scenario: Scenario): SoundCue[] {
  const total = durationInFrames(scenario);
  return sceneSpans(scenario)
    .flatMap(({ scene, from }) => [
      ...typeCues(scene).map(([seconds, sound, volume]) => ({
        at: from + framesOf(seconds),
        sound,
        volume,
      })),
      ...scene.sounds.filter(isSound).map((sound) => ({ at: from, sound, volume: OWN_SOUND })),
    ])
    .filter((cue) => cue.at >= 0 && cue.at < total);
}

/** The sound bed under the whole video; none when the Scenario has music instead. */
export interface BedCue {
  readonly sound: 'pad' | 'beat';
  readonly volume: number;
  readonly frames: number;
}

export function bedCue(scenario: Scenario): BedCue | null {
  if (scenario.music !== null || scenario.bed === 'none') return null;
  return {
    sound: scenario.bed,
    volume: scenario.bed === 'pad' ? 0.5 : 0.65,
    frames: durationInFrames(scenario),
  };
}

/** The music track under a Scenario: where in the track it starts, how long it plays and how loud. */
export interface MusicCue {
  /** Frames into the track: the trim's `from`. */
  readonly startFrom: number;
  readonly frames: number;
  readonly volume: number;
}

/** The chosen track trimmed from–to, never longer than the video; none when nothing is chosen. */
export function musicCue(scenario: Scenario): MusicCue | null {
  const { music } = scenario;
  if (music === null) return null;
  return {
    startFrom: framesOf(music.from),
    frames: Math.min(durationInFrames(scenario), Math.max(1, framesOf(music.to - music.from))),
    volume: music.volume,
  };
}

/** The music's volume on frame `frame` of its cue: in over 0.5 s, out over its last second. */
export function musicVolume(frame: number, cue: MusicCue): number {
  const t = frame / FPS;
  const d = cue.frames / FPS;
  return cue.volume * prog(t, 0, 0.5) * (1 - prog(t, d - 1, 1));
}

/** A bed's volume on frame `frame`: the pad swells in over 0.5 s, either fades out over the last second. */
export function bedVolume(frame: number, cue: BedCue): number {
  const t = frame / FPS;
  const d = cue.frames / FPS;
  const swell = cue.sound === 'pad' ? prog(t, 0, 0.5) : 1;
  return cue.volume * swell * (1 - prog(t, d - 1, 1));
}
