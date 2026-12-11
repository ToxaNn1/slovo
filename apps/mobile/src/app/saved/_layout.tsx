import { ScreenStack } from '@/entries/screen-stack';

/**
 * A screen opened into the tab from outside it `withAnchor`, as the copy of a Curated Collection
 * from «У КОЛЕКЦІЯХ», lies over Saved, so its way back is Saved with the tab bar. Without
 * `withAnchor`, a link's screen keeps the stack it opens alone, as a Collection Link's copy does.
 */
export const unstable_settings = { anchor: 'index' };

/**
 * The Saved tab's own stack: the overview, Favorites, Collections → a Collection,
 * «Слова дня» and History, each list with the Entry screen its rows open.
 */
export default function SavedLayout() {
  return <ScreenStack />;
}
