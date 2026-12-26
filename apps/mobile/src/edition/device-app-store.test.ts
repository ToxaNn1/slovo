import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseActiveEdition } from './active-edition';

/** The device's key-value store, and whether its reads or writes fail. */
const disk = vi.hoisted(() => ({
  kept: new Map<string, string>(),
  readsFail: false,
  writesFail: false,
}));

vi.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemSync: (key: string) => {
      if (disk.readsFail) throw new Error('database is locked');
      return disk.kept.get(key) ?? null;
    },
    setItemSync: (key: string, value: string) => {
      if (disk.writesFail) throw new Error('disk is full');
      disk.kept.set(key, value);
    },
  },
}));

vi.mock('../diagnostics/log', () => ({ logError: () => undefined }));

/** A fresh app run: the store module as a new launch loads it. */
async function launch() {
  vi.resetModules();
  return (await import('./device-app-store')).deviceAppStore;
}

beforeEach(() => {
  disk.kept.clear();
  disk.readsFail = false;
  disk.writesFail = false;
});

describe('the app-level store on the device', () => {
  it('keeps a choice for the run when it cannot be written', async () => {
    const store = await launch();
    disk.writesFail = true;

    store.set('dueQuiz.held', '[1]');

    expect(store.get('dueQuiz.held')).toBe('[1]');
  });

  it('leaves the kept Edition on the device when its read failed, and runs as the chosen one', async () => {
    disk.kept.set('activeEdition', 'en');
    const store = await launch();
    disk.readsFail = true;

    const chosen = chooseActiveEdition({
      editionIds: ['uk', 'en'],
      defaultId: 'uk',
      deviceLanguages: ['uk'],
      appStore: store,
    });
    disk.readsFail = false;

    expect(chosen).toBe('uk');
    expect(store.get('activeEdition')).toBe('uk');
    expect(disk.kept.get('activeEdition')).toBe('en');
  });
});
