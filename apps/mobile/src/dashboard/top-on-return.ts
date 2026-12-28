import { useIsFocused, useNavigation, type NativeStackNavigationProp } from 'expo-router';
import type { ParamListBase } from 'expo-router/react-navigation';
import { useEffect, useLayoutEffect, type RefObject } from 'react';

/** What the Dashboard scrolls: its list, or none before it is drawn. */
type Scrolled = RefObject<{
  scrollTo: (to: { y: number; animated: boolean }) => void;
} | null>;

/**
 * Brings the Dashboard to its top on every return to it, whichever way leads
 * there (owner 28.12). A back swipe uncovers it before it has focus, so it goes
 * up once the screen that took its place has covered it whole; one left and
 * come back to sooner goes up in the render that gives it focus. The app coming
 * back from the background, or a sheet over it, takes no focus from it, so
 * the reader keeps their place.
 */
export function useTopOnReturn(list: Scrolled): void {
  const focused = useIsFocused();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  useLayoutEffect(() => {
    if (focused) toTop(list);
  }, [focused, list]);
  useEffect(
    () =>
      navigation.addListener('transitionEnd', ({ data: { closing } }) => {
        if (closing && !navigation.isFocused()) toTop(list);
      }),
    [list, navigation],
  );
}

function toTop(list: Scrolled) {
  list.current?.scrollTo({ y: 0, animated: false });
}
