import { APP_AUDIO_MODE, type AudioModule } from './sound-engine';

/** One loaded piece of `expo-audio`, as far as the Feed Music plays it. */
export interface FeedMusicAudioPlayer {
  loop: boolean;
  volume: number;
  play(): void;
  pause(): void;
  remove(): void;
}

/** The part of `expo-audio` the Feed Music uses. */
export interface FeedMusicAudioModule {
  createAudioPlayer(source: number): FeedMusicAudioPlayer;
  setAudioModeAsync: AudioModule['setAudioModeAsync'];
}

/** Calls `tick` again and again, `ms` apart, until the call it returns. */
export type Every = (tick: () => void, ms: number) => () => void;

/** The device's player of the Feed Music: one piece, round and round. */
export interface FeedMusicPlayer {
  /**
   * Has the piece play until the call it returns. Two screens may ask at
   * once, as one Feed opens over another: the last to ask is heard, and the
   * music stops once no one asks.
   */
  hold(piece: number): () => void;
  /** Makes the music quieter while a Word is read aloud. */
  duck(reading: boolean): void;
  /**
   * Stops a piece no one asks for. `expo-audio` starts what played as the app
   * left the foreground again when it comes back, also one faded out since,
   * which would play on unheard.
   */
  settle(): void;
}

/** How loud the music plays at most: under a voice, never over it. */
export const FEED_MUSIC_VOLUME = 0.5;
/** The share of that it keeps while a Word is read aloud. */
export const DUCKED = 0.15;
/** How long the music takes from silence to its full volume and back. */
export const FADE = 800;
const TICK = 50;

/**
 * The Feed Music over the device's audio. It fades in and out, and goes on
 * from where it stopped. Like the Interface sounds, it stays silent with the
 * ring switch off, mixes with the reader's own music and never plays in the
 * background. With no audio module it plays nothing, and a piece that fails
 * to play is silent.
 */
export function createFeedMusicPlayer(
  module: FeedMusicAudioModule | undefined,
  every: Every,
): FeedMusicPlayer {
  if (module === undefined)
    return { hold: () => () => undefined, duck: () => undefined, settle: () => undefined };
  const audio = module;
  /** Who asks for music now, the last one last. */
  let holders: readonly { readonly piece: number }[] = [];
  let loaded: { readonly piece: number; readonly player: FeedMusicAudioPlayer } | undefined;
  /** How loud the music is now, from 0 to 1. */
  let level = 0;
  let ducked = false;
  let stopFade: (() => void) | undefined;

  const target = () => (holders.length === 0 ? 0 : ducked ? DUCKED : 1);

  function load(piece: number): FeedMusicAudioPlayer {
    if (loaded?.piece === piece) return loaded.player;
    const old = loaded?.player;
    loaded = undefined;
    level = 0;
    old?.pause();
    old?.remove();
    audio.setAudioModeAsync(APP_AUDIO_MODE).catch(() => undefined);
    const player = audio.createAudioPlayer(piece);
    loaded = { piece, player };
    player.loop = true;
    player.volume = 0;
    return player;
  }

  function endFade() {
    stopFade?.();
    stopFade = undefined;
  }

  function step() {
    const to = target();
    const by = TICK / FADE;
    level = level < to ? Math.min(to, level + by) : Math.max(to, level - by);
    try {
      if (loaded !== undefined) loaded.player.volume = level * FEED_MUSIC_VOLUME;
      if (level === 0) loaded?.player.pause();
    } catch {
      // A player that fails is left as it is.
    }
    if (level === to) endFade();
  }

  function fade() {
    if (level !== target()) stopFade ??= every(step, TICK);
  }

  /** Plays the piece of the last who asks, or fades the music out when no one does. */
  function follow() {
    const wanted = holders.at(-1);
    try {
      if (wanted !== undefined) load(wanted.piece).play();
    } catch {
      // Music that fails to play stays silent.
    }
    fade();
  }

  return {
    hold(piece) {
      const holder = { piece };
      holders = [...holders, holder];
      follow();
      return () => {
        holders = holders.filter((other) => other !== holder);
        follow();
      };
    },
    duck(reading) {
      ducked = reading;
      fade();
    },
    settle() {
      try {
        if (holders.length === 0 && level === 0) loaded?.player.pause();
      } catch {
        // A player that fails is left as it is.
      }
    },
  };
}
