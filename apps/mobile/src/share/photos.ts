import type { PhotosSaveOutcome } from '@slovo/ui';

/** What saving a picture to Photos takes from the device. */
export interface PhotosPorts {
  /** Captures the picture's view as a PNG and returns its file. */
  capture(): Promise<string>;
  /** Adds the image file at a `file://` URL to Photos: «saved», or «denied» without the reader's access. */
  addImage(url: string): Promise<'saved' | 'denied'>;
}

/** A path as a `file://` URL. */
const fileUrl = (path: string) => (path.startsWith('file://') ? path : `file://${path}`);

/**
 * Saves a Share Card or a Word's wallpaper to Photos: captures it and adds the
 * file. Resolves to `saved`, `denied` when the reader gave Photos no access, or
 * `failed` when a step fails, so the reader can try again. Calls `onSaved` only
 * once the picture is in Photos. Writes no user state.
 */
export async function saveToPhotos(
  ports: PhotosPorts,
  onSaved: () => void,
): Promise<PhotosSaveOutcome> {
  try {
    const outcome = await ports.addImage(fileUrl(await ports.capture()));
    if (outcome === 'saved') onSaved();
    return outcome;
  } catch {
    return 'failed';
  }
}
