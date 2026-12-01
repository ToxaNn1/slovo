import { normScenario, type Scenario, SIZES } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import {
  bedCue,
  durationInFrames,
  FPS,
  FRAME_SIZES,
  musicCue,
  musicVolume,
  sceneOpacity,
  sceneSpans,
  soundCues,
} from './timeline';

const scenario = (input: object, music: Scenario['music'] = null): Scenario => ({
  ...normScenario(input),
  music,
});
const track = '0b6f9a8e-3c1d-4f6a-9b2e-7d5c4a3b2e1f';

describe('the timeline of a Scenario', () => {
  const twoScenes = scenario({
    scenes: [
      { type: 'shout', text: 'ЛАБАРДАН', dur: 2.5, mascot: 'shouts' },
      { type: 'end', dur: 3 },
    ],
  });

  it('runs as long as its scenes, at 30 frames a second', () => {
    expect(durationInFrames(twoScenes)).toBe(5.5 * FPS);
  });

  it('plays the scenes in order, each for its own duration', () => {
    expect(sceneSpans(twoScenes).map(({ from, frames }) => ({ from, frames }))).toEqual([
      { from: 0, frames: 75 },
      { from: 75, frames: 90 },
    ]);
    expect(sceneSpans(twoScenes).map((span) => span.scene.type)).toEqual(['shout', 'end']);
  });

  it('knows each size, 1080 pixels on the short side', () => {
    for (const size of SIZES)
      expect(Math.min(FRAME_SIZES[size].width, FRAME_SIZES[size].height)).toBe(1080);
  });

  it('fades a scene in and out, but the last one only in and the end card not at all', () => {
    expect(sceneOpacity({ frame: 0, frames: 90, type: 'text', last: false })).toBe(0);
    expect(sceneOpacity({ frame: 45, frames: 90, type: 'text', last: false })).toBe(1);
    expect(sceneOpacity({ frame: 89, frames: 90, type: 'text', last: false })).toBeLessThan(0.2);
    expect(sceneOpacity({ frame: 89, frames: 90, type: 'text', last: true })).toBe(1);
    expect(sceneOpacity({ frame: 0, frames: 90, type: 'end', last: true })).toBe(1);
  });
});

describe('the sounds of a Scenario', () => {
  it('cues each scene type at its beats and the scene’s own sounds at its start', () => {
    const cues = soundCues(
      scenario({
        scenes: [
          { type: 'text', text: 'Привіт', dur: 2, sounds: ['chime'] },
          { type: 'tiles', text: 'КОТ', dur: 3 },
        ],
      }),
    );
    expect(cues).toContainEqual({ at: 1, sound: 'whoosh', volume: 0.4 });
    expect(cues).toContainEqual({ at: 0, sound: 'chime', volume: 0.6 });
    expect(cues.filter((cue) => cue.sound.startsWith('knock-')).map((cue) => cue.at)).toEqual([
      66, 69, 71,
    ]);
    expect(cues.map((cue) => cue.sound)).toEqual(
      expect.arrayContaining(['knock-1', 'knock-2', 'knock-3']),
    );
  });

  it('plays a scene’s recorded story effects at its start', () => {
    const cues = soundCues(
      scenario({ scenes: [{ type: 'text', text: 'Калюжа', dur: 2, sounds: ['splash', 'goose'] }] }),
    );
    expect(cues).toContainEqual({ at: 0, sound: 'splash', volume: 0.6 });
    expect(cues).toContainEqual({ at: 0, sound: 'goose', volume: 0.6 });
  });

  it('drops a sound we do not have and any cue before the start or after the end', () => {
    const s = scenario({ scenes: [{ type: 'end', dur: 1, sounds: ['nope', 'pop'] }] });
    const cues = soundCues(s);
    expect(cues.map((cue) => cue.sound)).not.toContain('nope');
    for (const cue of cues) {
      expect(cue.at).toBeGreaterThanOrEqual(0);
      expect(cue.at).toBeLessThan(durationInFrames(s));
    }
  });

  it('lays the bed under the whole video unless a music track is chosen', () => {
    const scenes = [{ type: 'end', dur: 4 }];
    expect(bedCue(scenario({ bed: 'pad', scenes }))).toEqual({
      sound: 'pad',
      volume: 0.5,
      frames: 120,
    });
    expect(bedCue(scenario({ bed: 'none', scenes }))).toBeNull();
    const withMusic = scenario(
      { bed: 'beat', scenes },
      { trackId: track, from: 10, to: 20, volume: 0.7 },
    );
    expect(bedCue(withMusic)).toBeNull();
  });

  it('plays the music trimmed from–to, at its own volume, no longer than the video', () => {
    const s = scenario(
      { scenes: [{ type: 'end', dur: 4 }] },
      { trackId: track, from: 10, to: 30, volume: 0.7 },
    );
    expect(musicCue(s)).toEqual({ startFrom: 300, frames: 120, volume: 0.7 });
    const short = scenario(
      { scenes: [{ type: 'end', dur: 4 }] },
      { trackId: track, from: 0, to: 2, volume: 1 },
    );
    expect(musicCue(short)).toMatchObject({ frames: 60 });
    expect(musicCue(scenario({ scenes: [{ type: 'end', dur: 2 }] }))).toBeNull();
  });

  it('fades the music in and out around its own volume', () => {
    const cue = { startFrom: 0, frames: 120, volume: 0.8 };
    expect(musicVolume(0, cue)).toBe(0);
    expect(musicVolume(60, cue)).toBeCloseTo(0.8);
    expect(musicVolume(119, cue)).toBeLessThan(0.1);
  });
});
