import { useWindowDimensions } from 'react-native';

import { phoneColumnWidth } from '../tokens';

/**
 * The width of the phone column the app is drawn in: the window's, and at
 * most `phoneColumnWidth` on a tablet or an unfolded phone, where the column
 * stands in the window's middle (review 26.12). Art and motion sized across
 * the screen take it, not the window's width.
 */
export function useColumnWidth(): number {
  const { width } = useWindowDimensions();
  return Math.min(width, phoneColumnWidth);
}
