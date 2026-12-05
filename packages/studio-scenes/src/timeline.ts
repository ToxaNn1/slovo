import { type Size, STUDIO_FPS, STUDIO_SOUNDS, type StudioSoundId } from '@slovo/contracts/studio';

/** Frames per second of every studio video. */
export const FPS = STUDIO_FPS;

/** The pixels of each size; 1080 on the short side. */
export const FRAME_SIZES: Readonly<
  Record<Size, { readonly width: number; readonly height: number }>
> = {
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
  '16:9': { width: 1920, height: 1080 },
};

/** Our sounds' ids: the contracts' one list, each id's file in `edition/sounds.ts`. */
export type SoundId = StudioSoundId;
export const SOUND_IDS: readonly SoundId[] = STUDIO_SOUNDS.map((sound) => sound.id);
