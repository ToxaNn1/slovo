import type { Size } from '@slovo/contracts/studio';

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
