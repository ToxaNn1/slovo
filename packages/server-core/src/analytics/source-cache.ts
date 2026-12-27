import type { Clock } from '../ports';

/** A value read from an outside source, with when it was read. */
export interface Fetched<T> {
  readonly value: T;
  readonly fetchedAt: Date;
}

/**
 * Keeps what one outside source (PostHog, Sentry) answered, per query key, for
 * a freshness: a read within it answers the kept value and its `fetchedAt`,
 * and calls the source no second time; a read while the same key is still
 * being read waits for that read. Kept in memory, so a restart forgets it. A
 * failed read is not kept, nor is one past its freshness once another key is
 * read, and past `maxSize` in all the values read first are dropped.
 */
export interface SourceCache<T> {
  read(key: string, fetch: () => Promise<T>): Promise<Fetched<T>>;
}

/**
 * A key's read, and when it was done and what it takes once it is: the check
 * on a read stays synchronous, so reads that arrive together share one fetch.
 */
interface Entry<T> {
  readonly reading: Promise<Fetched<T>>;
  done?: { readonly at: number; readonly size: number };
}

export function createSourceCache<T>({
  clock,
  freshForMs,
  maxSize = 500,
  sizeOf = () => 1,
}: {
  clock: Clock;
  freshForMs: number;
  /** The most the values kept take together, by `sizeOf`. */
  maxSize?: number;
  /** What one value takes, 1 for each by default. */
  sizeOf?: (value: T) => number;
}): SourceCache<T> {
  const kept = new Map<string, Entry<T>>();

  /** Drops the values past their freshness, then the oldest until the rest fit. */
  function prune(now: number): void {
    let size = 0;
    for (const [key, { done }] of kept) {
      if (done === undefined) continue;
      if (now - done.at >= freshForMs) kept.delete(key);
      else size += done.size;
    }
    for (const [key, { done }] of kept) {
      if (size <= maxSize) return;
      if (done === undefined) continue;
      kept.delete(key);
      size -= done.size;
    }
  }

  return {
    read(key, fetch) {
      const now = clock.now().getTime();
      const found = kept.get(key);
      // A read still running counts as fresh.
      if (found !== undefined && (found.done === undefined || now - found.done.at < freshForMs)) {
        return found.reading;
      }
      const entry: Entry<T> = {
        reading: Promise.resolve()
          .then(fetch)
          .then((value) => {
            const fetched = { value, fetchedAt: clock.now() };
            entry.done = { at: fetched.fetchedAt.getTime(), size: sizeOf(value) };
            prune(entry.done.at);
            return fetched;
          }),
      };
      // Read again, a key takes its place among the newest.
      kept.delete(key);
      kept.set(key, entry);
      entry.reading.catch(() => {
        if (kept.get(key) === entry) kept.delete(key);
      });
      return entry.reading;
    },
  };
}
