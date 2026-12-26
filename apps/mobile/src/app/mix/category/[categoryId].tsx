import { CategoryRoute } from '@/categories/category-board';

/** A Category of Words' screen opened from «Мій Мікс», over it on the tab's own stack. */
export default function MixCategoryRoute() {
  return <CategoryRoute of="word" stack="/mix" />;
}
