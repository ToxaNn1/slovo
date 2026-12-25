import type { WallpaperSaveOutcome } from '@slovo/ui';

/** What saving a wallpaper takes from the device. */
export interface WallpaperPorts {
  /** Captures the wallpaper's view as a PNG at the screen's scale and returns its file. */
  capture(): Promise<string>;
  /** Adds the image file at a `file://` URL to Photos: «saved», or «denied» without the reader's access. */
  addImage(url: string): Promise<'saved' | 'denied'>;
}

/** A path as a `file://` URL. */
const fileUrl = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

/**
 * Saves the wallpaper of a Word to Photos: captures it at this phone's screen
 * and adds the file. Resolves to `saved`, `denied` when the reader gave Photos
 * no access, or `failed` when a step fails, so the reader can try again.
 * Calls `onSaved` only once the picture is in Photos. Writes no user state.
 */
export async function saveWallpaper(
  ports: WallpaperPorts,
  onSaved: () => void,
): Promise<WallpaperSaveOutcome> {
  try {
    const outcome = await ports.addImage(fileUrl(await ports.capture()));
    if (outcome === 'saved') onSaved();
    return outcome;
  } catch {
    return 'failed';
  }
}
