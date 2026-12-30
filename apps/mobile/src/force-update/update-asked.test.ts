import { describe, expect, it, vi } from 'vitest';

import type { AppStore } from '../edition/active-edition';
import { keepUpdateAsked, updateAskDue } from './update-asked';

// The device's own store needs a native module; each test brings its own.
vi.mock('../edition/device-app-store', () => ({ deviceAppStore: undefined }));

function memoryStore(): AppStore {
  const kept = new Map<string, string>();
  return {
    get: (key) => kept.get(key),
    set: (key, value) => {
      kept.set(key, value);
    },
  };
}

describe('Asking for an update', () => {
  it('is due on a device never asked', () => {
    expect(updateAskDue(new Date('2027-01-10T09:00:00Z'), memoryStore())).toBe(true);
  });

  it('rests three days after it showed, then is due again', () => {
    const store = memoryStore();
    keepUpdateAsked(new Date('2027-01-10T09:00:00Z'), store);

    expect(updateAskDue(new Date('2027-01-10T09:00:00Z'), store)).toBe(false);
    expect(updateAskDue(new Date('2027-01-13T08:59:59Z'), store)).toBe(false);
    expect(updateAskDue(new Date('2027-01-13T09:00:00Z'), store)).toBe(true);
  });

  it('is due when the clock was set back before the last showing', () => {
    const store = memoryStore();
    keepUpdateAsked(new Date('2028-01-10T09:00:00Z'), store);

    expect(updateAskDue(new Date('2027-01-10T09:00:00Z'), store)).toBe(true);
  });
});
