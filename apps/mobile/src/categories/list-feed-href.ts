/** How many list Feeds this run has opened: each open's own number. */
let opens = 0;

/**
 * The href of a list's Feed (a Category's or a Curated Collection's) opened
 * on `entryId`, with a fresh `open` number each time. The Feed's route is a
 * hidden tab that stays mounted after the way back, so the route keys its
 * screen on that number: each open from the list starts on the tapped Entry
 * with its card's first tab, not where the last open was left (#2559).
 * `subcategoryId` keeps a Category's Feed to that Subcategory's Words.
 */
export function listFeedHref(path: string, entryId: string, subcategoryId?: string): string {
  opens += 1;
  const part =
    subcategoryId === undefined ? '' : `&subcategory=${encodeURIComponent(subcategoryId)}`;
  return `${path}?from=${encodeURIComponent(entryId)}&open=${String(opens)}${part}`;
}
