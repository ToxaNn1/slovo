import { CategoryRoute } from '@/categories/category-board';
import { useSegmentParam } from '@/route-params';

/**
 * A Category's screen from the Card back of its Word Chip, whose way back is the card;
 * drawn afresh for each Category, as this hidden tab stays mounted.
 */
export default function CategoryOfCardRoute() {
  const categoryId = useSegmentParam('categoryId');
  return <CategoryRoute key={categoryId} of="word" stack="/card" />;
}
