import { CategoryRoute } from '@/categories/category-board';

/** A Category of Words' screen opened from Settings › «Мій Мікс», over it on the tab's own stack. */
export default function SettingsCategoryRoute() {
  return <CategoryRoute of="word" stack="/settings" />;
}
