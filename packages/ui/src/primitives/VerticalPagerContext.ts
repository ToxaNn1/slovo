import { createContext } from 'react';
import type { PanGesture } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';

/** Turns a `VerticalPager` from code. */
export interface VerticalPagerHandle {
  /** Moves to the page at `index` in 300 ms, or with a cross-fade under Reduce Motion. */
  turnTo(index: number): void;
  /**
   * Puts the page at `index` on screen at once, without motion, as when pages
   * before the current one left or came back and the page on screen moved
   * with them. Nothing turned, so it doesn't call `onIndexChange`.
   */
  showPage(index: number): void;
}

/** Where a page's scroll stands: its offset and the furthest it can go. */
export interface PageScroll {
  readonly y: number;
  readonly max: number;
}

export interface PagerContextValue {
  /** The pager's swipe, which a page's scroll view runs alongside. */
  readonly pan: PanGesture;
  /** Each drawn page's scroll, by page index; a page without a scroll view has none. */
  readonly scrolls: SharedValue<Record<number, PageScroll>>;
  /** Whether a drag is turning the page now, so the page's content holds still. */
  readonly turning: SharedValue<boolean>;
  /** Whether a page's content scrolled since the drag started, which a page's scroll view tells. */
  readonly scrolled: SharedValue<boolean>;
  /** The page the last swipe or turn went to, on the UI thread. */
  readonly turnedTo: SharedValue<number>;
  /** The page the screen last came to rest on, alone on screen, on the UI thread. */
  readonly settled: SharedValue<number>;
  /** The page on screen, in pages, on the UI thread; fractional while a swipe moves. */
  readonly position: SharedValue<number>;
  /** Turns to a page as `turnTo` does; the same function for the pager's whole life. */
  readonly turnTo: (index: number) => void;
}

export const PagerContext = createContext<PagerContextValue | undefined>(undefined);
export const PageIndexContext = createContext(0);
