import { describe, expect, it, vi } from 'vitest';

import {
  createFeedMusicPlayer,
  DUCK_FADE,
  DUCKED,
  FADE,
  FEED_MUSIC_VOLUME,
  type FeedMusicAudioModule,
  WATCH,
} from './feed-music-player';

/** The device's audio, with every piece it loaded, and a clock the test moves. */
function device() {
  const players: {
    piece: number;
    playing: boolean;
    removed: boolean;
    loop: boolean;
    volume: number;
  }[] = [];
  const setAudioModeAsync = vi.fn(() => Promise.resolve());
  const audio: FeedMusicAudioModule = {
    setAudioModeAsync,
    createAudioPlayer(piece) {
      const player = {
        piece,
        playing: false,
        removed: false,
        loop: false,
        volume: 1,
        play() {
          player.playing = true;
        },
        pause() {
          player.playing = false;
        },
        remove() {
          player.removed = true;
        },
      };
      players.push(player);
      return player;
    },
  };
  const ticks = new Set<{ tick: () => void; ms: number }>();
  return {
    audio,
    players,
    setAudioModeAsync,
    ticks,
    every: (tick: () => void, ms: number) => {
      const timer = { tick, ms };
      ticks.add(timer);
      return () => ticks.delete(timer);
    },
    /** Lets the audio mode be set, then moves the clock. */
    pass: async (ms: number) => {
      await Promise.resolve();
      await Promise.resolve();
      for (let at = 50; at <= ms; at += 50)
        for (const timer of Array.from(ticks)) if (at % timer.ms === 0) timer.tick();
    },
  };
}

describe('createFeedMusicPlayer', () => {
  it('fades the piece in from silence, looped, and stops its clock at the full volume', async () => {
    const { audio, every, players, pass, ticks } = device();
    createFeedMusicPlayer(audio, every).hold(7);

    await pass(0);
    expect(players).toMatchObject([{ piece: 7, playing: true, loop: true, volume: 0 }]);
    await pass(FADE / 2);
    expect(players[0]?.volume).toBeCloseTo(FEED_MUSIC_VOLUME / 2);
    await pass(FADE / 2);
    expect(players[0]?.volume).toBe(FEED_MUSIC_VOLUME);
    expect(Array.from(ticks, ({ ms }) => ms)).toEqual([WATCH]);
  });

  it('mixes with other audio and keeps to the ring switch and the foreground', () => {
    const { audio, every, setAudioModeAsync } = device();
    createFeedMusicPlayer(audio, every).hold(7);

    expect(setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: false,
    });
  });

  it('fades out before it pauses, and goes on with the same player', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    await pass(FADE);

    release();
    await pass(FADE / 2);
    expect(players[0]).toMatchObject({ playing: true });
    await pass(FADE / 2);
    expect(players[0]).toMatchObject({ playing: false, removed: false, volume: 0 });

    music.hold(7);
    await pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);
  });

  it('plays on while one Feed hands over to another, whichever comes first', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const first = music.hold(7);
    await pass(FADE);

    const second = music.hold(7);
    first();
    await pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);

    second();
    music.hold(7);
    await pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);
  });

  it('unloads the piece when another one is picked', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    await pass(FADE);
    release();
    music.hold(8);
    await pass(FADE);

    expect(players).toMatchObject([
      { piece: 7, playing: false, removed: true },
      { piece: 8, playing: true, volume: FEED_MUSIC_VOLUME },
    ]);
  });

  it('fades the old piece out while the new one fades in', async () => {
    const { audio, every, players, pass, ticks } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    await pass(FADE);
    release();
    music.hold(8);
    await pass(FADE / 2);

    expect(players).toMatchObject([
      { piece: 7, playing: true, removed: false },
      { piece: 8, playing: true },
    ]);
    for (const { volume } of players) expect(volume).toBeCloseTo(FEED_MUSIC_VOLUME / 2);

    await pass(FADE / 2);
    expect(players[0]).toMatchObject({ playing: false, removed: true, volume: 0 });
    expect(Array.from(ticks, ({ ms }) => ms)).toEqual([WATCH]);
  });

  it('goes on with a piece picked again before it faded out', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    let release = music.hold(7);
    await pass(FADE);
    for (const piece of [8, 7]) {
      release();
      release = music.hold(piece);
      await pass(FADE / 4);
    }
    expect(players[0]?.volume).toBe(FEED_MUSIC_VOLUME);

    await pass(FADE);
    expect(players).toMatchObject([
      { piece: 7, playing: true, removed: false, volume: FEED_MUSIC_VOLUME },
      { piece: 8, playing: false, removed: true },
    ]);
  });

  it('fades every piece out when the reader taps through several and leaves', async () => {
    const { audio, every, players, pass, ticks } = device();
    const music = createFeedMusicPlayer(audio, every);
    let release = music.hold(7);
    await pass(FADE);
    for (const piece of [8, 9]) {
      release();
      release = music.hold(piece);
      await pass(FADE / 4);
    }
    release();
    await pass(FADE);

    expect(players.map(({ piece, playing, volume }) => [piece, playing, volume])).toEqual([
      [7, false, 0],
      [8, false, 0],
      [9, false, 0],
    ]);
    expect(players.map(({ removed }) => removed)).toEqual([true, true, false]);
    expect(ticks.size).toBe(0);
  });

  it('stops again a piece the system started as the app came back, unless someone asks for it', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    await pass(FADE);
    music.settle();
    expect(players[0]).toMatchObject({ playing: true });

    release();
    await pass(FADE);
    Object.assign(players[0] ?? {}, { playing: true });
    music.settle();
    expect(players[0]).toMatchObject({ playing: false });
  });

  it('goes quieter while a Word is read, and stays silent if no one asks for music', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    await pass(FADE);

    music.duck(true);
    await pass(DUCK_FADE);
    expect(players[0]?.volume).toBeCloseTo(FEED_MUSIC_VOLUME * DUCKED);
    music.duck(false);
    await pass(DUCK_FADE);
    expect(players[0]?.volume).toBeLessThan(FEED_MUSIC_VOLUME / 2);
    music.duck(true);
    release();
    await pass(FADE);
    music.duck(false);
    await pass(FADE);
    expect(players[0]).toMatchObject({ playing: false, volume: 0 });
  });

  it('does not play before the audio mode is set, nor once the Feed left by then', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    expect(players).toEqual([]);
    release();
    await pass(FADE);
    expect(players).toEqual([]);

    music.hold(7);
    await pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);
  });

  it('tells once that the system stopped the music, and not for music no one asks for', async () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const stopped = vi.fn();
    music.onStopped(stopped);
    const release = music.hold(7);
    await pass(WATCH * 3);
    expect(stopped).not.toHaveBeenCalled();

    Object.assign(players[0] ?? {}, { playing: false });
    await pass(WATCH);
    expect(stopped).not.toHaveBeenCalled();
    await pass(WATCH * 3);
    expect(stopped).toHaveBeenCalledTimes(1);

    release();
    await pass(WATCH * 3);
    expect(stopped).toHaveBeenCalledTimes(1);
    music.hold(7);
    await pass(WATCH * 3);
    expect(players[0]).toMatchObject({ playing: true });
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('is silent with no audio module and with a piece that fails to load', () => {
    const { audio, every } = device();
    const broken: FeedMusicAudioModule = {
      ...audio,
      createAudioPlayer: () => {
        throw new Error('no such file');
      },
    };
    for (const module of [undefined, broken])
      expect(() => {
        const music = createFeedMusicPlayer(module, every);
        music.duck(true);
        music.hold(7)();
      }).not.toThrow();
  });
});
