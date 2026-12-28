import { SubcategoryRoute } from '@/categories/category-board';
import { useSegmentParam } from '@/route-params';

/**
 * A Subcategory's screen, from its tile on the Category's that a Card back opened;
 * drawn afresh for each, as this hidden tab stays mounted.
 */
export default function SubcategoryOfCardRoute() {
  const categoryId = useSegmentParam('categoryId');
  const subcategoryId = useSegmentParam('subcategoryId');
  return <SubcategoryRoute key={`${categoryId ?? ''}/${subcategoryId ?? ''}`} />;
}
