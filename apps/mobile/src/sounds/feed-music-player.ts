import { APP_AUDIO_MODE, type AudioModule } from './sound-engine';

/** One loaded piece of `expo-audio`, as far as the Feed Music plays it. */
export interface FeedMusicAudioPlayer {
  loop: boolean;
  volume: number;
  /** Whether it sounds now: false also once the system paused it. */
  readonly playing: boolean;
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
  /**
   * Calls the listener when music someone asks for does not play: an Android
   * phone set to vibrate, or headphones pulled out of an iPhone.
   */
  readonly onStopped: (listener: () => void) => void;
}

/** How loud the music plays at most: under a voice, never over it. */
export const FEED_MUSIC_VOLUME = 0.5;
/** The share of that it keeps while a Word is read aloud. */
export const DUCKED = 0.15;
/** How long the music takes from silence to its full volume and back. */
export const FADE = 800;
/** How long it takes to go quieter for a Word, which may itself last half a second. */
export const DUCK_FADE = 150;
const TICK = 50;
/** How often the player checks that the music it was asked for plays. */
export const WATCH = 1000;

/**
 * The Feed Music over the device's audio. It fades in and out, one piece into
 * another too, and goes on from where it stopped. Like the Interface sounds, it stays silent with the
 * ring switch off, mixes with the reader's own music and never plays in the
 * background. With no audio module it plays nothing, and a piece that fails
 * to play is silent.
 */
export function createFeedMusicPlayer(
  module: FeedMusicAudioModule | undefined,
  every: Every,
): FeedMusicPlayer {
  if (module === undefined)
    return {
      hold: () => () => undefined,
      duck: () => undefined,
      settle: () => undefined,
      onStopped: () => undefined,
    };
  const audio = module;
  /** Who asks for music now, the last one last. */
  let holders: readonly { readonly piece: number }[] = [];
  let loaded: { readonly piece: number; readonly player: FeedMusicAudioPlayer } | undefined;
  /** How loud the music is now, from 0 to 1. */
  let level = 0;
  /** The pieces another one took the place of, until each has faded out. */
  let leaving: readonly {
    readonly piece: number;
    readonly player: FeedMusicAudioPlayer;
    readonly level: number;
  }[] = [];
  let ducked = false;
  let stopFade: (() => void) | undefined;
  let stopWatch: (() => void) | undefined;
  /** How many checks in a row found the music not playing. */
  let missed = 0;
  let tellStopped: () => void = () => undefined;
  /**
   * Whether the audio mode is set. Until then `play` would take the audio
   * from the reader's own music instead of mixing with it.
   */
  let mode: 'unset' | 'setting' | 'set' = 'unset';

  const target = () => (holders.length === 0 || mode !== 'set' ? 0 : ducked ? DUCKED : 1);

  function load(piece: number): FeedMusicAudioPlayer {
    if (loaded?.piece === piece) return loaded.player;
    if (loaded !== undefined) leaving = [...leaving, { ...loaded, level }];
    loaded = undefined;
    level = 0;
    const back = leaving.find((other) => other.piece === piece);
    if (back !== undefined) {
      leaving = leaving.filter((other) => other !== back);
      loaded = { piece, player: back.player };
      level = back.level;
      return back.player;
    }
    const player = audio.createAudioPlayer(piece);
    loaded = { piece, player };
    player.loop = true;
    player.volume = 0;
    return player;
  }

  function setMode() {
    if (mode !== 'unset') return;
    mode = 'setting';
    const ready = () => {
      mode = 'set';
      follow();
    };
    audio.setAudioModeAsync(APP_AUDIO_MODE).then(ready, ready);
  }

  /** Two checks in a row, for a piece still loading is not playing yet either. */
  function watch() {
    let playing = false;
    try {
      playing = loaded?.player.playing ?? false;
    } catch {
      // A player that fails does not play.
    }
    missed = playing ? 0 : missed + 1;
    if (missed === 2) tellStopped();
  }

  function endFade() {
    stopFade?.();
    stopFade = undefined;
  }

  /** Brings every piece that leaves one step nearer to silence, and unloads it there. */
  function stepLeaving() {
    const by = TICK / (ducked ? DUCK_FADE : FADE);
    leaving = leaving.flatMap(({ piece, player, level: from }) => {
      const next = Math.max(0, from - by);
      try {
        player.volume = next * FEED_MUSIC_VOLUME;
        if (next === 0) {
          player.pause();
          player.remove();
        }
      } catch {
        // A player that fails is left as it is.
      }
      return next === 0 ? [] : [{ piece, player, level: next }];
    });
  }

  function step() {
    stepLeaving();
    const to = target();
    // Quieter for a Word at once; every other change is slow.
    const by = TICK / (ducked && to === DUCKED && level > to ? DUCK_FADE : FADE);
    level = level < to ? Math.min(to, level + by) : Math.max(to, level - by);
    try {
      if (loaded !== undefined) loaded.player.volume = level * FEED_MUSIC_VOLUME;
      if (level === 0) loaded?.player.pause();
    } catch {
      // A player that fails is left as it is.
    }
    if (level === to && leaving.length === 0) endFade();
  }

  function fade() {
    if (level !== target() || leaving.length > 0) stopFade ??= every(step, TICK);
  }

  /** Plays the piece of the last who asks, or fades the music out when no one does. */
  function follow() {
    const wanted = holders.at(-1);
    if (wanted === undefined) {
      stopWatch?.();
      stopWatch = undefined;
      missed = 0;
    } else if (mode === 'set') {
      try {
        load(wanted.piece).play();
      } catch {
        // Music that fails to play stays silent.
      }
      stopWatch ??= every(watch, WATCH);
    } else {
      setMode();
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
    onStopped(listener) {
      tellStopped = listener;
    },
  };
}
