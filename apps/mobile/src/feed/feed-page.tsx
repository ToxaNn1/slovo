import type { FeedHeaderRows } from '@slovo/ui';
import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEditionInEffect } from '../edition/remote-switches';
import { useTabBarHeight } from '../shell/edition-tabs';

/** The Feed header's rows in effect, the same object while they stay. */
export function useFeedHeaderRows(): FeedHeaderRows {
  const { top } = useSafeAreaInsets();
  const toolsRow = useEditionInEffect().isFeatureEnabled('searchButton');
  return useMemo(() => ({ top, toolsRow }), [top, toolsRow]);
}

/**
 * The height the Feed's pager fills: the window over the room the tabs keep
 * for their bar. The pager draws its first card at it before it is laid out,
 * so the Feed opened afresh never paints a frame without its card.
 */
export function useFeedPagerHeight(): number {
  return useWindowDimensions().height - useTabBarHeight();
}
