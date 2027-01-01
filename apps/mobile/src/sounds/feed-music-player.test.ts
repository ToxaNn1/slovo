import { describe, expect, it, vi } from 'vitest';

import {
  createFeedMusicPlayer,
  DUCKED,
  FADE,
  FEED_MUSIC_VOLUME,
  type FeedMusicAudioModule,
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
    pass(ms: number) {
      for (let at = 0; at < ms; at += 50) for (const { tick } of Array.from(ticks)) tick();
    },
  };
}

describe('createFeedMusicPlayer', () => {
  it('fades the piece in from silence, looped, and stops its clock at the full volume', () => {
    const { audio, every, players, pass, ticks } = device();
    createFeedMusicPlayer(audio, every).hold(7);

    expect(players).toMatchObject([{ piece: 7, playing: true, loop: true, volume: 0 }]);
    pass(FADE / 2);
    expect(players[0]?.volume).toBeCloseTo(FEED_MUSIC_VOLUME / 2);
    pass(FADE / 2);
    expect(players[0]?.volume).toBe(FEED_MUSIC_VOLUME);
    expect(ticks.size).toBe(0);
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

  it('fades out before it pauses, and goes on with the same player', () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    pass(FADE);

    release();
    pass(FADE / 2);
    expect(players[0]).toMatchObject({ playing: true });
    pass(FADE / 2);
    expect(players[0]).toMatchObject({ playing: false, removed: false, volume: 0 });

    music.hold(7);
    pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);
  });

  it('plays on while one Feed hands over to another, whichever comes first', () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const first = music.hold(7);
    pass(FADE);

    const second = music.hold(7);
    first();
    pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);

    second();
    music.hold(7);
    pass(FADE);
    expect(players).toMatchObject([{ playing: true, volume: FEED_MUSIC_VOLUME }]);
  });

  it('unloads the piece when another one is picked', () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    music.hold(7)();
    music.hold(8);
    pass(FADE);

    expect(players).toMatchObject([
      { piece: 7, playing: false, removed: true },
      { piece: 8, playing: true, volume: FEED_MUSIC_VOLUME },
    ]);
  });

  it('stops again a piece the system started as the app came back, unless someone asks for it', () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    pass(FADE);
    music.settle();
    expect(players[0]).toMatchObject({ playing: true });

    release();
    pass(FADE);
    Object.assign(players[0] ?? {}, { playing: true });
    music.settle();
    expect(players[0]).toMatchObject({ playing: false });
  });

  it('goes quieter while a Word is read, and stays silent if no one asks for music', () => {
    const { audio, every, players, pass } = device();
    const music = createFeedMusicPlayer(audio, every);
    const release = music.hold(7);
    pass(FADE);

    music.duck(true);
    pass(FADE);
    expect(players[0]?.volume).toBeCloseTo(FEED_MUSIC_VOLUME * DUCKED);
    release();
    pass(FADE);
    music.duck(false);
    pass(FADE);
    expect(players[0]).toMatchObject({ playing: false, volume: 0 });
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
