/**
 * What the Core modules share to keep their changes one at a time and tell
 * their subscribers. Internal: `index.ts` does not export it.
 */

/**
 * Makes the queue of a module: the call it returns runs each change after the
 * one before it, so each one starts from what that one left. A change that
 * fails does not hold back the next, and none is handed what the one before
 * it answered.
 */
export function createInTurn(): <T>(change: () => Promise<T>) => Promise<T> {
  let lastChange: Promise<unknown> = Promise.resolve();
  return (change) => {
    const result = lastChange.then(() => change());
    lastChange = result.catch(() => undefined);
    return result;
  };
}

/**
 * The subscribers of a module: its `subscribe`, and `tell` to call every
 * listener after a change, with what the change was when the module says.
 */
export interface Subscribers<Change = void> {
  subscribe: (listener: (change: Change) => void) => () => void;
  tell: (change: Change) => void;
}

/** Makes the subscribers of a module. */
export function createSubscribers<Change = void>(): Subscribers<Change> {
  const listeners = new Set<(change: Change) => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    tell(change) {
      for (const listener of listeners) listener(change);
    },
  };
}

/** Newest first; things made at the same instant in a stable order. */
export function newestFirst<T>(time: (item: T) => Date, key: (item: T) => string) {
  return (first: T, second: T): number => {
    const byTime = time(second).getTime() - time(first).getTime();
    if (byTime !== 0) return byTime;
    const [one, other] = [key(first), key(second)];
    return one < other ? -1 : one > other ? 1 : 0;
  };
}
