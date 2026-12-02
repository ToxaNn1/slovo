import { Storage } from 'expo-sqlite/kv-store';

import { logError } from '../diagnostics/log';
import type { AppStore } from './active-edition';

/**
 * The app-level store on the device: a key-value SQLite database of its own,
 * read synchronously, since the Edition is chosen before anything else opens,
 * and a screen can draw what it keeps at once. When it can't be read or
 * written, a choice lasts the run.
 */
export const deviceAppStore: AppStore = {
  get(key) {
    try {
      return Storage.getItemSync(key) ?? undefined;
    } catch (error) {
      logError('Could not read the app-level store', error);
      return undefined;
    }
  },
  set(key, value) {
    try {
      Storage.setItemSync(key, value);
    } catch (error) {
      logError('Could not write the app-level store', error);
    }
  },
};
