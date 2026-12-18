import { ScreenStack } from '@/entries/screen-stack';

/** A link to a screen of the stack, such as a Category's, opens it over the Dashboard, its way back. */
export const unstable_settings = { anchor: 'index' };

/**
 * The «Стрічка» tab's own stack: the Dashboard, and the screens it opens over
 * itself, which a back swipe or «Назад» pops: the Categories (k1), a Category,
 * the Curated Collections, a Curated Collection and a Word of «Попередні слова».
 * The group leaves their paths as they were: `/categories`, `/category/<id>`.
 */
export default function HomeLayout() {
  return <ScreenStack />;
}
