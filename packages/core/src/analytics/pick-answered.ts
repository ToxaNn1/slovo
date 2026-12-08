import type { Analytics } from './analytics';

/** A pick answered, as `pickAnswered` names it: the option keys in the order shown and the place picked. */
export interface PickAnswered {
  /** The Game Mode's id, or `yesterday-quiz` or `due-quiz`. */
  readonly mode: string;
  /** The Entry the pick asked about. */
  readonly entryId: string;
  readonly keys: readonly string[];
  /** The place of the option picked among `keys`. */
  readonly chosen: number;
  readonly right: boolean;
}

/**
 * Sends `pickAnswered` (ticket #2617), unless the place picked has no key; a
 * send that fails is let go, as the Game's own events are.
 */
export function trackPick(
  analytics: Pick<Analytics, 'track'> | undefined,
  { mode, entryId, keys, chosen, right }: PickAnswered,
): void {
  const chosenKey = keys[chosen];
  if (analytics === undefined || chosenKey === undefined) return;
  void analytics
    .track('pickAnswered', { mode, entryId, options: [...keys], chosen: chosenKey, right })
    .catch(() => undefined);
}
