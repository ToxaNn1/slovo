import { Redirect } from 'expo-router';

import { useBlockCategories } from '@/categories/categories';
import { CategoryFeedScreen } from '@/categories/category-feed';
import { useQueryParam, useSegmentParam } from '@/route-params';
import { useEditionInEffect } from '@/edition/remote-switches';

/**
 * A Category's Feed, from a tap on a Word of its screen, opened
 * on the Word `from`, drawn afresh for each `open`, as this hidden tab stays
 * mounted. An id the Language Pack doesn't have, or
 * `categoryFeed` off, returns to the Dashboard.
 */
export default function CategoryFeedRoute() {
  const categoryId = useSegmentParam('categoryId');
  const from = useQueryParam('from');
  const open = useQueryParam('open');
  const category = useBlockCategories('word').find(({ id }) => id === categoryId);
  const categoryFeed = useEditionInEffect().isFeatureEnabled('categoryFeed');
  if (category === undefined || !categoryFeed) return <Redirect href="/" />;
  return <CategoryFeedScreen key={open} category={category} from={from ?? ''} />;
}
