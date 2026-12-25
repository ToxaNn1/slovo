import { Redirect } from 'expo-router';

import { useBlockCategories, useSubcategories } from '@/categories/categories';
import { CategoryFeedScreen } from '@/categories/category-feed';
import { useQueryParam, useSegmentParam } from '@/route-params';
import { useEditionInEffect } from '@/edition/remote-switches';

/**
 * A Category's Feed, from a tap on a Word of its screen, opened
 * on the Word `from`, of the Subcategory `subcategory` alone when given
 * (ADR 0239), drawn afresh for each `open`, as this hidden tab stays
 * mounted. An id the Language Pack or the Category doesn't have, or
 * `categoryFeed` off, returns to the Dashboard.
 */
export default function CategoryFeedRoute() {
  const categoryId = useSegmentParam('categoryId');
  const from = useQueryParam('from');
  const open = useQueryParam('open');
  const subcategoryId = useQueryParam('subcategory');
  const category = useBlockCategories('word').find(({ id }) => id === categoryId);
  const subcategory = useSubcategories(category).find(({ id }) => id === subcategoryId);
  const categoryFeed = useEditionInEffect().isFeatureEnabled('categoryFeed');
  const unknown = subcategoryId !== undefined && subcategory === undefined;
  if (category === undefined || unknown || !categoryFeed) return <Redirect href="/" />;
  return (
    <CategoryFeedScreen
      key={open}
      category={category}
      subcategory={subcategory}
      from={from ?? ''}
    />
  );
}
