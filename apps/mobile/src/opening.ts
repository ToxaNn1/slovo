import { useSyncExternalStore } from 'react';

/** A source a screen can subscribe to, such as a Core module: it tells its listeners when it changes. */
export interface Source {
  subscribe(listener: () => void): () => void;
}

export type OpeningState<T> =
  | { readonly status: 'loading' }
  | {
      readonly status: 'failed';
      /** Opens it again, for every screen that shows it. */
      readonly retry: () => void;
    }
  | { readonly status: 'ready'; readonly value: T };

/**
 * Something the shell opens once per app run and every screen shares, such as
 * the Language Pack or the Core composition, and may reopen while the app
 * runs. It is a source like a Core module: its snapshot is `state`, and it
 * tells its subscribers of each change.
 */
export interface Opening<T> extends Source {
  /** Where the opening stands; the first read starts it. */
  readonly state: OpeningState<T>;
  /**
   * What it opened, once it is ready. The first call starts it, and a call on
   * an opening that failed opens it again. It rejects when this opening
   * fails, so what waits on it, such as another opening over it, never waits
   * for ever.
   */
  opened(): Promise<T>;
  /**
   * What it opened, once every reopen asked so far has ended: the new value
   * of a reopen in flight, not the one it replaces, which read the user state
   * before it and so never learns of what is written through the old one; the
   * old value when the reopen fails. A change the reader takes back, such as
   * the undo of a toast, runs in it. Rejects as `opened()` does.
   */
  latest(): Promise<T>;
  /**
   * Opens it again, such as the composition over a user state a sync
   * changed. It stays ready with what it opened until the new value is open,
   * then is ready with that and tells its subscribers once. A reopen that
   * fails is reported and keeps the old value; the fallback is not used.
   * Reopens run in turn, each after the one before ends. One asked while the
   * opening still opens waits for it; an opening not read yet or failed has
   * nothing to reopen, since its first read or its retry opens it afresh.
   * The old value is closed once the subscribers are told of the new one.
   * With `readAgain`, a write made through the old value while the new one
   * opens is read again in the new one before the subscribers have it, and
   * one made through a value replaced already is read again in the value
   * open now, so no write is lost to the value that read before it.
   * Settles once it ends, and never rejects.
   */
  reopen(): Promise<void>;
}

const loading = { status: 'loading' } as const;

/**
 * Opens `open` on the first read and shares it for the app run, until a
 * reopen opens it again and hands the old value to `close`. Each value
 * `open` opens calls its `written` once a write it made is applied, which
 * `readAgain` reads in the latest value when another one made it. A failure
 * is reported to `onError`; then the opening is ready with `fallback` when it
 * has one, or it fails with a retry that opens it again. Once ready it stays
 * ready, also through a reopen, so the fallback is used at most once.
 */
export function openOnce<T>(
  open: (written: () => void) => Promise<T>,
  {
    onError,
    fallback,
    close,
    readAgain,
  }: {
    onError: (error: unknown) => void;
    fallback?: () => Promise<T>;
    /** Closes a value a reopen replaced, once nothing reads it any more. */
    close?: (old: T) => void;
    /** Reads again in the latest value what another value wrote (`written`). */
    readAgain?: (value: T) => Promise<void>;
  },
): Opening<T> {
  let state: OpeningState<T> | undefined;
  const listeners = new Set<() => void>();
  /** The last reopen asked, which the next one waits for. */
  let reopening = Promise.resolve();
  /** Why the last opening failed, which `opened()` rejects with. */
  let failure = new Error('The opening failed');
  /** Which `open` opened the value the opening is ready with. */
  let currentBy: object | undefined;
  /** The `open` of a reopen in flight, and whether another value wrote meanwhile. */
  let inFlight: { readonly by: object; wrote: boolean } | undefined;
  /** A read again of the value open now that is asked but not started, which a later write joins. */
  let readAgainAsked = false;

  /** Opens a value whose writes say which `open` made it. */
  function openOne(): { by: object; value: Promise<T> } {
    const by = {};
    return {
      by,
      value: open(() => {
        wrote(by);
      }),
    };
  }

  function wrote(by: object): void {
    if (readAgain === undefined) return;
    if (inFlight !== undefined) {
      if (by !== inFlight.by) inFlight.wrote = true;
      return;
    }
    if (by === currentBy || state?.status !== 'ready' || readAgainAsked) return;
    readAgainAsked = true;
    // In turn with the reopens, so `latest` waits for it.
    reopening = reopening.then(async () => {
      readAgainAsked = false;
      if (state?.status === 'ready') await readAgainIn(state.value);
    });
  }

  async function readAgainIn(value: T): Promise<void> {
    try {
      await readAgain?.(value);
    } catch (error) {
      onError(error);
    }
  }

  function change(changed: OpeningState<T>): void {
    state = changed;
    for (const listener of listeners) listener();
  }

  async function attempt(): Promise<{ by: object; value: T }> {
    const opened = openOne();
    try {
      return { by: opened.by, value: await opened.value };
    } catch (error) {
      if (fallback === undefined) throw error;
      onError(error);
      return { by: {}, value: await fallback() };
    }
  }

  function start(): void {
    attempt().then(
      ({ by, value }) => {
        currentBy = by;
        change({ status: 'ready', value });
      },
      (error: unknown) => {
        onError(error);
        failure =
          error instanceof Error ? error : new Error('The opening failed', { cause: error });
        const failed: OpeningState<T> = {
          status: 'failed',
          retry() {
            // Only the failure on screen opens again; a second tap finds it loading.
            if (state !== failed) return;
            change(loading);
            start();
          },
        };
        change(failed);
      },
    );
  }

  /** Resolves once the opening is not loading: ready, failed, or never read. */
  function settled(): Promise<void> {
    return new Promise((resolve) => {
      if (state?.status !== 'loading') {
        resolve();
        return;
      }
      const unsubscribe = opening.subscribe(() => {
        if (state?.status === 'loading') return;
        unsubscribe();
        resolve();
      });
    });
  }

  async function reopenWhenSettled(): Promise<void> {
    await settled();
    if (state?.status !== 'ready') return;
    const old = state.value;
    const opened = openOne();
    const reopen = { by: opened.by, wrote: false };
    inFlight = reopen;
    let value: T;
    try {
      value = await opened.value;
      // A write through the old value that the new one read before: read again until none came meanwhile.
      while (reopen.wrote) {
        reopen.wrote = false;
        await readAgainIn(value);
      }
    } catch (error) {
      onError(error);
      // The old value stays open: a write the failed one would have read is read again in it.
      if (reopen.wrote) await readAgainIn(old);
      return;
    } finally {
      inFlight = undefined;
    }
    currentBy = opened.by;
    change({ status: 'ready', value });
    // Every subscriber has the new value: what still holds the old one only lets go of it.
    close?.(old);
  }

  function current(): OpeningState<T> {
    if (state === undefined) {
      state = loading;
      start();
    }
    return state;
  }

  const opening: Opening<T> = {
    get state() {
      return current();
    },
    opened() {
      const now = current();
      if (now.status === 'ready') return Promise.resolve(now.value);
      if (now.status === 'failed') now.retry();
      return new Promise((resolve, reject) => {
        const unsubscribe = opening.subscribe(() => {
          const settledState = state;
          if (settledState?.status === 'loading') return;
          unsubscribe();
          if (settledState?.status === 'ready') resolve(settledState.value);
          else reject(failure);
        });
      });
    },
    latest() {
      return reopening.then(() => opening.opened());
    },
    reopen() {
      reopening = reopening.then(reopenWhenSettled);
      return reopening;
    },
    subscribe(listener) {
      current();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return opening;
}

/** The two calls `useSyncExternalStore` takes to keep a screen on one snapshot of a source. */
export interface Binding<T> {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => T;
}

/** One subscription per source, so a screen that binds again on every render never resubscribes. */
const subscriptions = new WeakMap<Source, Binding<unknown>['subscribe']>();

/**
 * Binds a snapshot of a source: a Core module of the composition, a module
 * that opens apart from it, or an opening. `snapshot` must return one value
 * until the source changes (a module's own state or list, not a new object).
 */
export function bind<S extends Source, T>(source: S, snapshot: (source: S) => T): Binding<T> {
  let subscribe = subscriptions.get(source);
  if (subscribe === undefined) {
    subscribe = (listener) => source.subscribe(listener);
    subscriptions.set(source, subscribe);
  }
  return { subscribe, snapshot: () => snapshot(source) };
}

/** Reads a snapshot of a source and keeps the screen subscribed to it. */
export function useSubscribed<S extends Source, T>(source: S, snapshot: (source: S) => T): T {
  const binding = bind(source, snapshot);
  return useSyncExternalStore(binding.subscribe, binding.snapshot);
}

/**
 * What an opening opened, for a screen drawn under the gate that waits for it
 * (`Opened`), so the screen never sees it loading or failed.
 */
export function useOpened<T>(opening: Opening<T>): T {
  const state = useSubscribed(opening, ({ state }) => state);
  if (state.status !== 'ready') throw new Error('Draw this screen under the gate of its opening.');
  return state.value;
}
