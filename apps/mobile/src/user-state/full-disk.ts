import type { Source } from '../opening';

/** SQLite's failure on a full disk, with its code before it, as a statement says it, or bare, as `execAsync` does. */
const fullDiskFailure = /database or disk is full|SQLITE_FULL/i;

/** Whether SQLite failed because the phone has no room left (`SQLITE_FULL`). */
export function isFullDisk(error: unknown): boolean {
  return error instanceof Error && fullDiskFailure.test(error.message);
}

/** Whether the user state met a full disk in this app run, and whether the reader was told, which is once. */
export interface FullDisk extends Source {
  readonly state: 'not-met' | 'to-tell' | 'told';
  /** Hears each failure of the user state; one that is no full disk changes nothing. */
  hear(error: unknown): void;
  /** The reader is told, so no later failure tells again. */
  told(): void;
}

export function createFullDisk(): FullDisk {
  let state: FullDisk['state'] = 'not-met';
  const listeners = new Set<() => void>();
  function change(next: FullDisk['state']): void {
    state = next;
    for (const listener of listeners) listener();
  }
  return {
    get state() {
      return state;
    },
    hear(error) {
      if (state === 'not-met' && isFullDisk(error)) change('to-tell');
    },
    told() {
      if (state === 'to-tell') change('told');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The full disk of the app run, which the device's user state tells and the root layout shows. */
export const deviceFullDisk = createFullDisk();
