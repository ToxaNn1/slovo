import { Storage } from 'expo-sqlite/kv-store';

import { logError } from '../diagnostics/log';
import type { AppStore } from './active-edition';

/** What the run set, which it reads first, so a choice lasts the run when the device can't keep it. */
const setThisRun = new Map<string, string>();
/** The keys whose read failed this run: what is on the device for them is not known, so a set keeps them for the run alone. */
const unread = new Set<string>();

/**
 * The app-level store on the device: a key-value SQLite database of its own,
 * read synchronously, since the Edition is chosen before anything else opens,
 * and a screen can draw what it keeps at once. When it can't be read or
 * written, a choice lasts the run, and a key it could not read is not
 * written over, so a failed read never replaces what the device keeps,
 * such as the chosen Edition.
 */
export const deviceAppStore: AppStore = {
  get(key) {
    const set = setThisRun.get(key);
    if (set !== undefined) return set;
    try {
      return Storage.getItemSync(key) ?? undefined;
    } catch (error) {
      logError('Could not read the app-level store', error);
      unread.add(key);
      return undefined;
    }
  },
  set(key, value) {
    setThisRun.set(key, value);
    if (unread.has(key)) return;
    try {
      Storage.setItemSync(key, value);
    } catch (error) {
      logError('Could not write the app-level store', error);
    }
  },
};
