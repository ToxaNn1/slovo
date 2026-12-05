import { Audio, interpolate, Sequence, useVideoConfig } from 'remotion';

import { SFX } from '@slovo/studio-scenes';

/*
 * The videos' sounds are the synthesised set of @slovo/studio-scenes
 * (its assets/sounds/SOUNDS.md), the same files the Studio plays. This file
 * is the videos' mix of them.
 */

const knocks = [SFX['knock-1'], SFX['knock-2'], SFX['knock-3']] as const;

/** A sound effect starting on frame `at`. */
export function Sfx({ src, at, volume = 1 }: { src: string; at: number; volume?: number }) {
  return (
    <Sequence from={at} name="Sound" layout="none">
      <Audio src={src} volume={volume} />
    </Sequence>
  );
}

/** A tile landing on frame `at`; the three knocks take turns so a row doesn't drone. */
export function Knock({ at, index, volume = 0.8 }: { at: number; index: number; volume?: number }) {
  return <Sfx src={knocks[index % knocks.length] ?? SFX['knock-1']} at={at} volume={volume} />;
}

/**
 * The mix, in one place (the sound designer's levels). The final loudness
 * (−14 LUFS, −1 dBTP) is a separate ffmpeg pass over the render, not done here.
 */
export const levels = {
  pad: 0.5,
  beat: 0.65,
  /** Рупор's shout: the same in every video. */
  horn: 0.4,
  /** The end card: the swish in, the chime on «Тримай слово.», the pop on the store badge. */
  endSwish: 0.45,
  endChime: 0.55,
  endPop: 0.5,
  /** The Stress mark landing on its vowel: one plucked string, the same in every video. */
  stress: 0.5,
  /** A recorded word, once there is one (see `Voice`). */
  voice: 1,
} as const;

/** How long horn.wav sounds, in frames at 30 fps: what follows the shout should land after it. */
export const hornLength = 27;

/** Рупор's shout on frame `at`, at the level every video uses. */
export function Horn({ at, volume = levels.horn }: { at: number; volume?: number }) {
  return <Sfx src={SFX.horn} at={at} volume={volume} />;
}

/**
 * The slot for the voice: «Рупор вимовляє слово». Nothing is recorded yet,
 * so a video passes no `src` and this plays nothing. Once a recording exists,
 * put it in apps/video/voice/<lemma>.wav, import it in the video and pass it
 * here with the frame the word should be heard on: right after the shout
 * (about `hornLength` frames after `Horn`), under the tiles landing.
 */
export function Voice({
  src,
  at,
  volume = levels.voice,
}: {
  src?: string;
  at: number;
  volume?: number;
}) {
  if (src === undefined) return null;
  return (
    <Sequence from={at} name="Voice" layout="none">
      <Audio src={src} volume={volume} />
    </Sequence>
  );
}

/**
 * The bed under a whole video: a warm pad throughout and, from `beatFrom`,
 * a one-bar 120 BPM loop. The loop is the slot for the owner's beat: replace
 * the beat file of @slovo/studio-scenes (or `SFX.beat` here) with the track and every video takes it.
 * The pad fades in and out; the beat comes in at full level, so its first
 * downbeat lands under the shout, and only fades out.
 */
export function Bed({ beatFrom, volume = 1 }: { beatFrom: number; volume?: number }) {
  const { durationInFrames, fps } = useVideoConfig();
  const fadeOut = (frame: number, start: number) =>
    interpolate(frame, [durationInFrames - start - fps, durationInFrames - start], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  const fadeIn = (frame: number) =>
    interpolate(frame, [0, fps * 0.5], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <>
      <Audio
        src={SFX.pad}
        loop
        volume={(f) => fadeIn(f) * fadeOut(f, 0) * levels.pad * volume}
        name="Bed: pad"
      />
      <Sequence from={beatFrom} name="Bed: beat" layout="none">
        <Audio src={SFX.beat} loop volume={(f) => fadeOut(f, beatFrom) * levels.beat * volume} />
      </Sequence>
    </>
  );
}
