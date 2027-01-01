import { openTrackedUserState, type TrackedUserState, type UserStatePort } from '@slovo/core';
import { openDatabaseAsync } from 'expo-sqlite';

import { deviceClock } from '../device/device-clock';
import { logError } from '../diagnostics/log';
import { deviceAppStore } from '../edition/device-app-store';
import { moveHubChoices } from '../game/move-hub-choices';
import { openOnce, type Opening } from '../opening';
import { deviceFullDisk, type FullDisk } from './full-disk';
import {
  openSqliteUserState,
  WAIT_WHILE_LOCKED,
  type UserStateDatabase,
} from './user-state-sqlite';

/** The id of the UA Edition, the one Edition of 0.x, whose reader's store is on the phone. */
const FIRST_EDITION_ID = 'uk';

/** The slice of expo-sqlite that opens a database by name. */
export type OpenDatabase = (name: string) => Promise<UserStateDatabase>;

/**
 * Each Edition's user state lives in its own writable database in the app's
 * documents directory, never in the read-only Language Pack (spec #51), so
 * History, Streak, XP, badges and Review are per Edition (ADR 0065). The UA
 * Edition keeps the database of 0.x, so a reader who updates in place finds
 * all of it as the UA Edition's, with nothing moved.
 */
export function userStateDatabaseName(editionId: string): string {
  return editionId === FIRST_EDITION_ID ? 'user-state.db' : `user-state-${editionId}.db`;
}

/**
 * The user state of an Edition as it opened: from its database on the phone, or in memory
 * when that database failed to open, so nothing in it lasts past the app run and it holds
 * none of the reader's stored marks, the installed marker included.
 */
export type StoredUserState =
  | { readonly kind: 'stored'; readonly userState: TrackedUserState }
  | { readonly kind: 'in-memory'; readonly userState: TrackedUserState };

/** The port with each failed write told to `fullDisk`: every write of the user state passes here. */
function tellingFullDisk(port: UserStatePort, fullDisk: FullDisk): UserStatePort {
  return {
    ...port,
    async write(changes) {
      try {
        await port.write(changes);
      } catch (error) {
        fullDisk.hear(error);
        throw error;
      }
    },
  };
}

async function openStoredUserState(
  editionId: string,
  openDatabase: OpenDatabase,
  fullDisk: FullDisk,
): Promise<StoredUserState> {
  const db = await openDatabase(userStateDatabaseName(editionId));
  // Turning WAL on takes the lock too.
  await db.execAsync(WAIT_WHILE_LOCKED);
  // Reads go on while a write commits on its own connection.
  await db.execAsync('PRAGMA journal_mode = WAL');
  const port = tellingFullDisk(await openSqliteUserState(db), fullDisk);
  const userState = await openTrackedUserState({ port, clock: deviceClock });
  await moveHubChoices({ editionId, appStore: deviceAppStore, port });
  return { kind: 'stored', userState };
}

/**
 * The user state of the active Edition, opened once per app run, before the settings and the
 * composition, and shared by every feature, so each of their writes is
 * tracked. The app still works without it, on the Edition's defaults: choices
 * last until it quits, and the Shell keeps the Account and Sync closed over it.
 * `fullDisk` hears why it failed to open and each write that failed.
 */
export function storedUserStateOpening(
  editionId: string,
  openDatabase: OpenDatabase = openDatabaseAsync,
  fullDisk: FullDisk = deviceFullDisk,
): Opening<StoredUserState> {
  return openOnce(() => openStoredUserState(editionId, openDatabase, fullDisk), {
    onError(error) {
      fullDisk.hear(error);
      logError('Could not open the user state; nothing will be kept', error);
    },
    fallback: async () => ({
      kind: 'in-memory',
      userState: await openTrackedUserState({ clock: deviceClock }),
    }),
  });
}
