/** The Entry whose card opens its share sheet as it shows, asked by the widget's share button. */
let shareOnShow: string | undefined;

/**
 * Asks the card of this Entry to open its share sheet once as it shows, as
 * the widget's share button asks; the next ask, or `forgetShareWhenShown`,
 * drops it.
 */
export function shareWhenShown(entryId: string): void {
  shareOnShow = entryId;
}

/** Drops the ask to share this Entry as its card shows, if no card took it yet. */
export function forgetShareWhenShown(entryId: string): void {
  if (shareOnShow === entryId) shareOnShow = undefined;
}

/** Whether the card of this Entry opens its share sheet as it shows; the first card to ask takes it. */
export function takeShareWhenShown(entryId: string): boolean {
  if (shareOnShow !== entryId) return false;
  shareOnShow = undefined;
  return true;
}
