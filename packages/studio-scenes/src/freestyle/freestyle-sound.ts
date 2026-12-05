import { FREESTYLE_CUE_VOLUME, type FreestyleVideo } from '@slovo/contracts/studio';
import { isValidElement } from 'react';

import { prog } from '../edition';
import { FPS, SOUND_IDS, type SoundId } from '../timeline';
import { drawOf, endCardFrom, freestyleDurationInFrames } from './freestyle-api';

/*
 * A free-style video's sound: the cues its module places with `Sound`, our
 * chime as the end card starts, and the pad bed under the story (01.12).
 */

/** The pad bed's volume under the story. */
export const FREESTYLE_BED_VOLUME = 0.45;
/** At most this many cues of a module play: a module that spams sounds is cut short. */
const MAX_CUES = 24;

/**
 * The audio a free-style composition can mount at once: every cue a module
 * may place, the end card's chime and the pad bed. A Player of a free-style
 * video shares this many audio tags; past its count Remotion throws and the
 * preview shows nothing (6 cues blanked the default 5 on 01.12).
 */
export const FREESTYLE_AUDIO_TAGS = MAX_CUES + 2;

export interface FreestyleSoundCue {
  readonly sound: SoundId;
  /** The frame it starts on. */
  readonly at: number;
  readonly volume: number;
}

type Video = Pick<FreestyleVideo, 'seconds' | 'endCard'>;
type Draw = (props: Readonly<Record<string, unknown>>) => unknown;

/** `Sound`, as a module places one: `h(Sound, { id, at, volume })`. It draws nothing. */
export function Sound(): null {
  return null;
}

/** The frames the story fills: up to the end card, or the whole video without one. */
function storyFrames(video: Video): number {
  return endCardFrom(video) ?? freestyleDurationInFrames(video);
}

const isSound = (id: unknown): id is SoundId =>
  typeof id === 'string' && (SOUND_IDS as readonly string[]).includes(id);

/** One placed `Sound` as a cue, or null for an unknown id, no frame, or a frame past the story. */
function cueOf(props: Readonly<Record<string, unknown>>, story: number): FreestyleSoundCue | null {
  const { id, at, volume } = props;
  if (!isSound(id) || typeof at !== 'number' || !Number.isFinite(at)) return null;
  const frame = Math.max(0, Math.round(at));
  if (frame >= story) return null;
  const loud =
    typeof volume === 'number' && Number.isFinite(volume) ? volume : FREESTYLE_CUE_VOLUME;
  return { sound: id, at: frame, volume: Math.min(1, Math.max(0, loud)) };
}

/** Every `Sound` in what a module drew, opening the module's own parts but none of ours. */
function soundsIn(
  node: unknown,
  ours: ReadonlySet<unknown>,
  found: (props: Readonly<Record<string, unknown>>) => void,
): void {
  if (Array.isArray(node)) {
    for (const child of node) soundsIn(child, ours, found);
    return;
  }
  if (!isValidElement<Readonly<Record<string, unknown>>>(node)) return;
  const draw = drawOf(node.type);
  if (draw === Sound) {
    found(node.props);
    return;
  }
  if (draw !== undefined) {
    if (ours.has(draw)) return;
    try {
      soundsIn(draw(node.props), ours, found);
    } catch {
      // the part fails on this frame: the drawing shows it, the scan goes on
    }
    return;
  }
  soundsIn(node.props['children'], ours, found);
}

/**
 * The sounds of a free-style video, in the order they start: each `Sound`
 * its module places on any frame (once per id and frame, an unknown id
 * ignored, the frame clamped to the story and the volume to 0–1, none on
 * the end card), then our chime as the end card starts. The module is
 * called for every frame here, as the composition calls it, so a cue drawn
 * only near its moment is found too.
 */
export function freestyleSoundCues(
  Video: Draw,
  api: Readonly<Record<string, unknown>>,
  video: Video,
): FreestyleSoundCue[] {
  const story = storyFrames(video);
  const ours = new Set(Object.values(api).filter((value) => typeof value === 'function'));
  const cues = new Map<string, FreestyleSoundCue>();
  for (let frame = 0; frame < story; frame += 1) {
    let drawn: unknown;
    try {
      drawn = Video({ ...api, frame });
    } catch {
      continue;
    }
    soundsIn(drawn, ours, (props) => {
      const cue = cueOf(props, story);
      const key = cue && `${cue.sound}@${String(cue.at)}`;
      if (cue && key !== null && !cues.has(key)) cues.set(key, cue);
    });
  }
  const placed = [...cues.values()].sort((a, b) => a.at - b.at).slice(0, MAX_CUES);
  const endCard = endCardFrom(video);
  return endCard === null
    ? placed
    : [...placed, { sound: 'chime', at: endCard, volume: FREESTYLE_CUE_VOLUME }];
}

/** The pad bed's volume on frame `frame`: in over 0.6 s, out over the story's last second. */
export function freestyleBedVolume(frame: number, video: Video): number {
  const t = frame / FPS;
  const end = storyFrames(video) / FPS;
  return FREESTYLE_BED_VOLUME * prog(t, 0, 0.6) * (1 - prog(t, end - 1, 1));
}

/**
 * How long a cue may play: a module's cue up to the end card, as the bed,
 * so a long sound such as the 30 s 'pad' never plays over it; our chime to
 * the end of the end card.
 */
export function freestyleCueFrames(cue: FreestyleSoundCue, video: Video): number {
  const story = storyFrames(video);
  return (cue.at < story ? story : freestyleDurationInFrames(video)) - cue.at;
}

/** How long the pad bed plays: the story, up to the end card. */
export function freestyleBedFrames(video: Video): number {
  return storyFrames(video);
}
