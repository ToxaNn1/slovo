import { afterAll, describe, expect, it } from '@jest/globals';
import { readFact, seedUserState } from '@slovo/core/testing';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { nodeDriver, type NodeDriver } from '../user-state/node-sqlite-driver';
import { openSqliteUserState } from '../user-state/user-state-sqlite';
import { deviceAppStore } from './device-app-store';
import { storedUserStateOpening, type OpenDatabase } from '../user-state/stored-user-state';
import { chooseActiveEdition, type AppStore } from './active-edition';

/** An app-level store in memory, as the device's keeps it between launches. */
function memoryAppStore(records: Record<string, string> = {}): AppStore {
  const kept = new Map(Object.entries(records));
  return {
    get: (key) => kept.get(key),
    set(key, value) {
      kept.set(key, value);
    },
  };
}

const editions = { editionIds: ['uk', 'pl'], defaultId: 'uk' };

describe('choosing the Edition at launch', () => {
  it('opens the Edition of the device language', () => {
    const choice = { ...editions, deviceLanguages: ['pl'], appStore: memoryAppStore() };

    expect(chooseActiveEdition(choice)).toBe('pl');
  });

  it('takes the first preferred language that has an Edition', () => {
    const choice = { ...editions, deviceLanguages: ['de', 'pl', 'uk'], appStore: memoryAppStore() };

    expect(chooseActiveEdition(choice)).toBe('pl');
  });

  it('opens the UA Edition when no device language has an Edition', () => {
    const choice = { ...editions, deviceLanguages: ['en', 'de'], appStore: memoryAppStore() };

    expect(chooseActiveEdition(choice)).toBe('uk');
  });

  it('opens the UA Edition when the device names no language', () => {
    const choice = { ...editions, deviceLanguages: [], appStore: memoryAppStore() };

    expect(chooseActiveEdition(choice)).toBe('uk');
  });

  it('keeps the Edition it chose when the device language changes', () => {
    const appStore = memoryAppStore();
    chooseActiveEdition({ ...editions, deviceLanguages: ['en'], appStore });

    expect(chooseActiveEdition({ ...editions, deviceLanguages: ['pl'], appStore })).toBe('uk');
  });

  it('chooses again when the kept Edition is no longer in the app', () => {
    const appStore = memoryAppStore({ activeEdition: 'cs' });

    expect(chooseActiveEdition({ ...editions, deviceLanguages: ['pl'], appStore })).toBe('pl');
  });
});

describe('the user state of each Edition', () => {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-editions-'));
  const opened: NodeDriver[] = [];
  /** The databases of the app's documents directory, by name. */
  const openDatabase: OpenDatabase = (name) => {
    const db = nodeDriver(join(dir, name));
    opened.push(db);
    return Promise.resolve(db);
  };
  afterAll(() => {
    for (const db of opened) db.close();
  });

  it('adopts the store of a 0.9 reader as the UA Edition’s, with nothing moved', async () => {
    // What 0.9 left on the phone: one user state, before there were Editions.
    const before = await openSqliteUserState(await openDatabase('user-state.db'));
    await seedUserState({ noCounters: true }, { port: before });

    const userState = (await storedUserStateOpening('uk', openDatabase).opened()).userState;

    expect(await readFact(userState, 'noCounters')).toBe(true);
  });

  it('keeps another Edition’s user state apart from the UA Edition’s', async () => {
    const ukPort = await openSqliteUserState(await openDatabase('user-state.db'));
    await seedUserState({ selfCheck: true }, { port: ukPort });

    const pl = (await storedUserStateOpening('pl', openDatabase).opened()).userState;
    const uk = (await storedUserStateOpening('uk', openDatabase).opened()).userState;

    expect(await readFact(pl, 'selfCheck')).toBeUndefined();
    expect(await readFact(uk, 'selfCheck')).toBe(true);
  });

  it('moves what an earlier version kept of the Game hub into the user state, once', async () => {
    deviceAppStore.set('gameHubMode.uk', 'timed');
    deviceAppStore.set('gameRulesSeen.uk.timed', 'seen');
    deviceAppStore.set('gameRulesSeen.uk.flashcards', 'seen');
    const failing: OpenDatabase = () => Promise.reject(new Error('disk I/O error'));
    // In memory it would be lost with the run, so it waits for the database.
    await storedUserStateOpening('uk', failing).opened();

    const uk = (await storedUserStateOpening('uk', openDatabase).opened()).userState;

    expect(await readFact(uk, 'gameHubChoice')).toBe('timed');
    expect([...(await readFact(uk, 'gameRulesSeen')).keys()].sort()).toEqual([
      'flashcards',
      'timed',
    ]);
    expect(deviceAppStore.get('gameHubMode.uk')).toBe('');
    expect(deviceAppStore.get('gameRulesSeen.uk.timed')).toBe('');

    // A choice made since is newer than one an old key would bring.
    deviceAppStore.set('gameHubMode.uk', 'stress');
    const again = (await storedUserStateOpening('uk', openDatabase).opened()).userState;
    expect(await readFact(again, 'gameHubChoice')).toBe('timed');
  });

  it('opens in memory, marked so, when the database fails to open', async () => {
    const failing: OpenDatabase = () => Promise.reject(new Error('disk I/O error'));

    const opened = await storedUserStateOpening('uk', failing).opened();

    expect(opened.kind).toBe('in-memory');
    expect(await readFact(opened.userState, 'selfCheck')).toBeUndefined();
  });

  it('opens from the database, marked so, when it opens', async () => {
    expect((await storedUserStateOpening('uk', openDatabase).opened()).kind).toBe('stored');
  });
});
