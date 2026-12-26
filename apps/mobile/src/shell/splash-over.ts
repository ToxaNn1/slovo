import { useSyncExternalStore } from 'react';

let playing = false;
const listeners = new Set<() => void>();

/** Keeps whether the launch splash covers the app, for what must wait until it is gone. */
export function setSplashPlaying(value: boolean): void {
  playing = value;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Whether the launch splash is gone. A sheet is a modal, drawn over the
 * splash too, so one that opens by itself waits for this.
 */
export function useSplashOver(): boolean {
  return useSyncExternalStore(subscribe, () => !playing);
}
