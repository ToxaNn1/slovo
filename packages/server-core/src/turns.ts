/** Work done one at a time for each key. */
export interface Turns {
  /**
   * Does the work once the work given before it under the key has settled;
   * none, with nothing done, when as many as may already wait there.
   */
  take<T>(key: string, work: () => Promise<T>): Promise<T> | undefined;
}

/** Turns with at most `mostWaiting` works waiting under a key beside the one being done. */
export function createTurns(mostWaiting: number): Turns {
  const lines = new Map<string, { last: Promise<unknown>; taken: number }>();
  return {
    take(key, work) {
      const line = lines.get(key) ?? { last: Promise.resolve(), taken: 0 };
      if (line.taken > mostWaiting) return undefined;
      const done = line.last.then(work);
      line.taken += 1;
      // A work that failed holds the next one back no longer than one that succeeded.
      line.last = done
        .catch(() => undefined)
        .then(() => {
          line.taken -= 1;
          if (line.taken === 0) lines.delete(key);
        });
      lines.set(key, line);
      return done;
    },
  };
}
