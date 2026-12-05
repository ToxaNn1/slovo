import type { FeedHeaderRows } from '@slovo/ui';
import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEditionInEffect } from '../edition/remote-switches';

/** The Feed header's rows in effect, the same object while they stay. */
export function useFeedHeaderRows(): FeedHeaderRows {
  const { top } = useSafeAreaInsets();
  const toolsRow = useEditionInEffect().isFeatureEnabled('searchButton');
  return useMemo(() => ({ top, toolsRow }), [top, toolsRow]);
}
