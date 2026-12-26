import { logError } from '../diagnostics/log';
import type { SharedFile } from '../shell-value';

/** What sharing a text file needs from the device: the cache, and the share sheet. */
export interface ShareFilePorts {
  /** Writes `text` to a cache file named `name` and gives its URL. */
  writeToCache(name: string, text: string): Promise<string>;
  openShareSheet(url: string, title: string): Promise<'shared' | 'cancelled'>;
  /** Deletes the cache file named `name`, if there is one. */
  deleteFromCache(name: string): void;
  /**
   * When a file the share window took goes: `whenClosed` once the window
   * closes (the iOS share sheet hands the file over before), `atNextLaunch`
   * at the app's next launch, as Android's chooser closes before the
   * receiving app may have read it (review 26.12).
   */
  readonly deleteShared: 'whenClosed' | 'atNextLaunch';
}

/**
 * Writes a file to the cache and hands it to the share sheet, then deletes it
 * once the sheet closes, shared, cancelled or failed, or once the write fails
 * part way: the Data export holds the reader's data in plain text, so no copy
 * stays behind on the device. A file Android's chooser took stays until the
 * next launch (`deleteShared`). A failed delete is logged and never stands in
 * for the share's answer or its own failure.
 */
export async function shareTextFile(
  ports: ShareFilePorts,
  { name, text, title }: SharedFile,
): Promise<'shared' | 'cancelled'> {
  let taken = false;
  try {
    const url = await ports.writeToCache(name, text);
    const answer = await ports.openShareSheet(url, title);
    taken = true;
    return answer;
  } finally {
    if (!taken || ports.deleteShared === 'whenClosed') deleteFrom(ports, name);
  }
}

function deleteFrom(ports: ShareFilePorts, name: string): void {
  try {
    ports.deleteFromCache(name);
  } catch (error) {
    logError('Could not delete a shared file from the cache', error);
  }
}
