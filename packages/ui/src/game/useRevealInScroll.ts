import { type RefObject, useCallback, useRef } from 'react';
import type {
  HostInstance,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
} from 'react-native';

import { useReduceMotion } from '../providers/useReduceMotion';
import { space } from '../tokens';

/** What a scroll view needs to bring a view of its content whole into sight. */
export interface RevealInScroll {
  readonly ref: RefObject<ScrollViewInstance | null>;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Scrolls just enough for `view` to show whole, with a margin, its top first. */
  readonly reveal: (view: HostInstance | null) => void;
}

/**
 * Brings a view inside a scroll view whole into sight once it has laid out,
 * such as the Games hub's chosen card that opened past the screen's edge (app
 * pass 07.12, B-14); the scroll glides there, or jumps under Reduce Motion.
 */
export function useRevealInScroll(): RevealInScroll {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const reduceMotion = useReduceMotion();
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);
  const reveal = useCallback(
    (view: HostInstance | null) => {
      // The next frame, once the view has laid out at its new size.
      requestAnimationFrame(() => {
        const list = ref.current;
        if (view === null || list === null) return;
        list.measureInWindow((_x, listTop, _width, listHeight) => {
          view.measureInWindow((_vx, top, _vw, height) => {
            const margin = space[4];
            const above = listTop + margin - top;
            const below = top + height - (listTop + listHeight - margin);
            // The top first: a card taller than the screen shows from its top.
            const by = above > 0 ? -above : below > 0 ? Math.min(below, -above) : 0;
            if (by === 0) return;
            list.scrollTo({ y: Math.max(0, offset.current + by), animated: !reduceMotion });
          });
        });
      });
    },
    [reduceMotion],
  );
  return { ref, onScroll, reveal };
}
