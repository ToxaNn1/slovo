import type { Composition } from '@slovo/core';

/** What of the Core's widget the Pinned Word item reaches. */
export type PinnableWidget = Pick<Composition['widget'], 'pin' | 'unpin' | 'pinned'>;

/**
 * Pins the Entry to the widgets, in place of any pinned before, or unpins it
 * when it is the Pinned Word now; then writes the Widget Snapshot, which the
 * Core leaves to the app. Answers whether the Entry is pinned afterwards.
 */
export async function togglePinnedWord(
  widget: PinnableWidget,
  entryId: string,
  writeSnapshot: () => void,
): Promise<boolean> {
  const pinnedNow = (await widget.pinned())?.entryId === entryId;
  if (pinnedNow) await widget.unpin();
  else await widget.pin(entryId);
  writeSnapshot();
  return !pinnedNow;
}
