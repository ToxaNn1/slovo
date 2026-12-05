import { describe, expect, it } from 'vitest';

import { guardedElement as h } from './freestyle-api';
import {
  FREESTYLE_AUDIO_TAGS,
  FREESTYLE_BED_VOLUME,
  freestyleBedVolume,
  freestyleCueFrames,
  freestyleSoundCues,
  Sound,
} from './freestyle-sound';

/*
 * Where a free-style video's sounds go: the cues a module places with
 * `Sound`, our chime on the end card, and the pad bed under the story.
 * A module here is a plain function, as the runner hands one back.
 */

const video = { seconds: 10, endCard: true } as const; // the end card starts on frame 240
const api = { h, Sound } as const;

type Draw = (props: Readonly<Record<string, unknown>>) => unknown;
const cuesOf = (Video: Draw, of: { seconds: number; endCard: boolean } = video) =>
  freestyleSoundCues(Video, api, of).filter((cue) => cue.at !== 240 || cue.sound !== 'chime');

describe('the sounds a module places', () => {
  it('plays each cue once at its frame, at its volume', () => {
    const cues = cuesOf(() =>
      h(
        'svg',
        {},
        h(Sound, { id: 'stamp', at: 30, volume: 0.6 }),
        h(Sound, { id: 'pluck', at: 75.4 }),
      ),
    );
    expect(cues).toEqual([
      { sound: 'stamp', at: 30, volume: 0.6 },
      { sound: 'pluck', at: 75, volume: 0.8 },
    ]);
  });

  it('plays a recorded story effect by its id, as our own sounds', () => {
    const cues = cuesOf(() =>
      h('svg', {}, h(Sound, { id: 'goose', at: 12 }), h(Sound, { id: 'splash', at: 40 })),
    );
    expect(cues).toEqual([
      { sound: 'goose', at: 12, volume: 0.8 },
      { sound: 'splash', at: 40, volume: 0.8 },
    ]);
  });

  it('finds a cue drawn only in some frames, or inside the module’s own part', () => {
    const Burst: Draw = (props) => h('g', {}, h(Sound, { id: 'pop', at: props['at'] }));
    const cues = cuesOf(({ frame }) =>
      h(
        'svg',
        {},
        Number(frame) > 100 && Number(frame) < 110 && h(Sound, { id: 'whoosh', at: 100 }),
        h(Burst, { at: 150 }),
      ),
    );
    expect(cues).toEqual([
      { sound: 'whoosh', at: 100, volume: 0.8 },
      { sound: 'pop', at: 150, volume: 0.8 },
    ]);
  });

  it('ignores an unknown id or a cue without a frame, never failing the video', () => {
    const cues = cuesOf(() =>
      h(
        'svg',
        {},
        h(Sound, { id: 'trumpet', at: 10 }),
        h(Sound, { id: 'pop' }),
        h(Sound, { id: 'pop', at: Number.NaN }),
        h(Sound, { id: 'swish', at: 20 }),
      ),
    );
    expect(cues).toEqual([{ sound: 'swish', at: 20, volume: 0.8 }]);
  });

  it('clamps the frame and the volume, and drops a cue on the end card', () => {
    const cues = cuesOf(() =>
      h(
        'svg',
        {},
        h(Sound, { id: 'crack', at: -12, volume: 3 }),
        h(Sound, { id: 'pop', at: 239, volume: -1 }),
        h(Sound, { id: 'stamp', at: 240 }),
        h(Sound, { id: 'stamp', at: 400 }),
      ),
    );
    expect(cues).toEqual([
      { sound: 'crack', at: 0, volume: 1 },
      { sound: 'pop', at: 239, volume: 0 },
    ]);
  });

  it('keeps a video alive when a frame throws: that frame places nothing', () => {
    const cues = cuesOf(({ frame }) => {
      if (frame === 0) throw new Error('boom');
      return h(Sound, { id: 'pop', at: 5 });
    });
    expect(cues).toEqual([{ sound: 'pop', at: 5, volume: 0.8 }]);
  });

  it('plays our chime as the end card starts, and none without one', () => {
    const silent = () => h('svg', {});
    expect(freestyleSoundCues(silent, api, video)).toEqual([
      { sound: 'chime', at: 240, volume: 0.8 },
    ]);
    expect(freestyleSoundCues(silent, api, { seconds: 10, endCard: false })).toEqual([]);
  });

  it('lets a video without an end card place a cue up to its last frame', () => {
    const cues = cuesOf(() => h(Sound, { id: 'pop', at: 299 }), { seconds: 10, endCard: false });
    expect(cues).toEqual([{ sound: 'pop', at: 299, volume: 0.8 }]);
  });

  it("stops a module's cue as the end card starts, so the 30 s 'pad' never plays over it", () => {
    const [pad] = cuesOf(() => h(Sound, { id: 'pad', at: 200, volume: 0.3 }));
    if (pad === undefined) throw new Error('No pad cue.');
    expect(freestyleCueFrames(pad, video)).toBe(40);
    const [last] = cuesOf(() => h(Sound, { id: 'pad', at: 290 }), {
      seconds: 10,
      endCard: false,
    });
    if (last === undefined) throw new Error('No cue on the last frames.');
    expect(freestyleCueFrames(last, { seconds: 10, endCard: false })).toBe(10);
  });

  it('plays our chime to the end of the end card', () => {
    const chime = freestyleSoundCues(() => h('svg', {}), api, video).at(-1);
    if (chime === undefined) throw new Error('No chime.');
    expect(freestyleCueFrames(chime, video)).toBe(60);
  });

  it('draws nothing itself', () => {
    expect(Sound()).toBeNull();
  });
});

describe('the pad bed under the story', () => {
  it('fades in over 0.6 s', () => {
    expect(freestyleBedVolume(0, video)).toBe(0);
    expect(freestyleBedVolume(9, video)).toBeCloseTo(FREESTYLE_BED_VOLUME / 2, 1);
    expect(freestyleBedVolume(18, video)).toBeCloseTo(FREESTYLE_BED_VOLUME);
    expect(FREESTYLE_BED_VOLUME).toBe(0.45);
  });

  it('fades out over the second before the end card', () => {
    expect(freestyleBedVolume(210, video)).toBeCloseTo(FREESTYLE_BED_VOLUME);
    expect(freestyleBedVolume(225, video)).toBeCloseTo(FREESTYLE_BED_VOLUME / 2, 2);
    expect(freestyleBedVolume(240, video)).toBe(0);
    expect(freestyleBedVolume(250, video)).toBe(0);
  });

  it('fades out over the last second without an end card', () => {
    const plain = { seconds: 10, endCard: false } as const;
    expect(freestyleBedVolume(260, plain)).toBeCloseTo(FREESTYLE_BED_VOLUME);
    expect(freestyleBedVolume(300, plain)).toBe(0);
  });
});

describe('the audio tags a free-style Player shares', () => {
  /** The audio the composition mounts: every cue, the chime among them, and the bed. */
  const mounted = (Video: Draw) => freestyleSoundCues(Video, api, video).length + 1;
  const ids = ['stamp', 'pluck', 'whoosh', 'pop', 'swish', 'chime'] as const;

  it('fit the six cues that blanked the preview on 01.12', () => {
    const six = () => h('svg', {}, ...ids.map((id, i) => h(Sound, { id, at: 10 + i * 20 })));
    expect(mounted(six)).toBe(8);
    expect(mounted(six)).toBeLessThanOrEqual(FREESTYLE_AUDIO_TAGS);
  });

  it('fit every cue a module that spams sounds can place', () => {
    const spam = () =>
      h('svg', {}, ...Array.from({ length: 200 }, (_, i) => h(Sound, { id: 'pop', at: i })));
    expect(mounted(spam)).toBe(FREESTYLE_AUDIO_TAGS);
  });
});
