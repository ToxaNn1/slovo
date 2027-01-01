'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- shared values change through `.value`; this module is off the compiler, as `VerticalPager.tsx` is in eslint.config.js */

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { useHoldRest } from './card-rest';
import {
  PageIndexContext,
  PagerContext,
  type PageScroll,
  type PagerContextValue,
} from './VerticalPagerContext';

const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

// The pages' scrolls change on the UI thread only, where the scroll handler
// changes them too. A change from the JS thread reaches the UI thread later,
// so the next page to read the scrolls in the same frame would miss it and
// write it back over: a page that grew too tall to fit, or shrank to fit, as
// a new font size does to every page at once, would keep its old scroll and
// stop the swipe from turning it.

/** Keeps the furthest `index`'s page can scroll, after its content or viewport changed. */
function keepMax(scrolls: SharedValue<Record<number, PageScroll>>, index: number, max: number) {
  'worklet';
  const y = Math.min(scrolls.value[index]?.y ?? 0, max);
  scrolls.value = { ...scrolls.value, [index]: { y, max } };
}

/** Keeps where `index`'s page stands, `y`, once the page came to that index from another. */
function keepAt(
  scrolls: SharedValue<Record<number, PageScroll>>,
  index: number,
  y: SharedValue<number>,
  max: number,
) {
  'worklet';
  scrolls.value = { ...scrolls.value, [index]: { y: Math.min(y.value, max), max } };
}

/** Forgets the scroll of `index`'s page, once that page is no longer drawn. */
function forget(scrolls: SharedValue<Record<number, PageScroll>>, index: number) {
  'worklet';
  const others = { ...scrolls.value };
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- keyed by page index
  delete others[index];
  scrolls.value = others;
}

/**
 * Whether the scroll view lies on the side of a card that is turned away:
 * the side in front owns the page's scroll meanwhile.
 */
export const CoveredScrollContext = createContext(false);

/**
 * The scrolling content of a `VerticalPager` page, for a page that may be
 * taller than the screen. It scrolls with the same swipe that turns pages,
 * and holds still while the swipe turns the page. One drawn inside another
 * owns the page's scroll while it is drawn, as a Word card's tab that scrolls
 * inside its fixed frame does. Outside a `VerticalPager`, as on the
 * Entry screen, it is a plain scroll view.
 */
export function PagerScrollView(props: PagerScrollViewProps) {
  const pager = useContext(PagerContext);
  const { onScrolledTo } = props;
  const holdRest = useHoldRest();
  // Unmounted in the middle of a scroll, it never tells its end.
  useEffect(
    () => () => {
      holdRest('scroll', false);
    },
    [holdRest],
  );
  return pager === undefined ? (
    <ScrollView
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      testID={props.testID}
      onLayout={(event: LayoutChangeEvent) => {
        props.onLayout?.(event);
        onScrolledTo?.(event.nativeEvent.layout.height);
      }}
      onContentSizeChange={props.onContentSizeChange}
      onScrollBeginDrag={() => {
        holdRest('scroll', true);
      }}
      onScrollEndDrag={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
        holdRest('scroll', false);
        onScrolledTo?.(reachOf(event));
      }}
      onMomentumScrollBegin={() => {
        holdRest('scroll', true);
      }}
      onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
        holdRest('scroll', false);
        onScrolledTo?.(reachOf(event));
      }}
      keyboardShouldPersistTaps="handled"
      // Android scrolls a scroll view inside another only when it is asked to.
      nestedScrollEnabled
      contentContainerStyle={props.contentContainerStyle}
    >
      {props.children}
    </ScrollView>
  ) : (
    <PageScrollView {...props} pager={pager} />
  );
}

interface PagerScrollViewProps {
  contentContainerStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
  /**
   * How far down the content the scroll reaches once laid out and each time
   * a scroll comes to rest: the bottom of the view, in the content's points.
   */
  onScrolledTo?: ((depth: number) => void) | undefined;
  /** A depth of the content to bring in sight at the view's foot, on each layout while it is given; only in a pager. */
  showsTo?: number | undefined;
  /** Told the view's own layout, after the page has read it. */
  onLayout?: ((event: LayoutChangeEvent) => void) | undefined;
  /** Told the content's size each time it changes, after the page has read it. */
  onContentSizeChange?: ((width: number, height: number) => void) | undefined;
}

/** The bottom of a scroll view's viewport, in its content's points. */
function reachOf(event: NativeSyntheticEvent<NativeScrollEvent>): number {
  const { contentOffset, layoutMeasurement } = event.nativeEvent;
  return contentOffset.y + layoutMeasurement.height;
}

/**
 * Hands the page's scroll to a `PagerScrollView` drawn inside the one that
 * provides it; the returned function hands it back.
 */
const NestScrollContext = createContext<(() => () => void) | undefined>(undefined);

function PageScrollView({
  contentContainerStyle,
  children,
  testID,
  onScrolledTo,
  onLayout,
  onContentSizeChange,
  showsTo,
  pager,
}: PagerScrollViewProps & { pager: PagerContextValue }) {
  const { pan, scrolls, turning, scrolled } = pager;
  const index = useContext(PageIndexContext);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const viewport = useRef(0);
  const content = useRef(0);
  /** Where the content holds while a swipe turns the page. */
  const heldAt = useSharedValue(0);
  /** Whether the content is on its way back to `heldAt`, which scrolls it too. */
  const puttingBack = useSharedValue(false);

  /** How many scroll views drawn inside this one own the page's scroll. */
  const nested = useRef(0);
  const outer = useContext(NestScrollContext);
  const covered = useContext(CoveredScrollContext);
  const holdRest = useHoldRest();

  const measure = useCallback(() => {
    if (nested.current > 0 || covered) return;
    scheduleOnUI(keepMax, scrolls, index, Math.max(content.current - viewport.current, 0));
  }, [index, scrolls, covered]);

  const nest = useCallback(() => {
    nested.current += 1;
    return () => {
      nested.current -= 1;
      measure();
    };
  }, [measure]);

  useEffect(() => {
    if (covered) return;
    const handBack = outer?.();
    // A page that moved to another index, or a side turned to the front again, keeps its scroll.
    if (nested.current === 0 && content.current > 0)
      scheduleOnUI(keepAt, scrolls, index, heldAt, Math.max(content.current - viewport.current, 0));
    return () => {
      scheduleOnUI(forget, scrolls, index);
      handBack?.();
    };
  }, [index, scrolls, outer, heldAt, covered]);

  const show = useCallback(() => {
    if (showsTo === undefined || viewport.current === 0) return;
    const y = Math.max(0, showsTo - viewport.current);
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [showsTo, scrollRef]);
  useEffect(show, [show]);

  const onScroll = useAnimatedScrollHandler((event) => {
    const y = event.contentOffset.y;
    if (turning.value) {
      // iOS tells of the scroll back before `scrollTo` returns, and may rest a hair
      // off `heldAt`: asking again from there would never end (MOBILE-8).
      if (puttingBack.value) return;
      puttingBack.value = true;
      scrollTo(scrollRef, 0, heldAt.value, false);
      puttingBack.value = false;
      return;
    }
    if (y !== heldAt.value) scrolled.value = true;
    heldAt.value = y;
    const max = Math.max(event.contentSize.height - event.layoutMeasurement.height, 0);
    scrolls.value = { ...scrolls.value, [index]: { y, max } };
  });

  return (
    <NestScrollContext value={nest}>
      <AnimatedScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={scrollRef}
        testID={testID}
        simultaneousWith={pan}
        // A sheet opened from the card is a child in React's tree (it is a Modal), and a
        // scroll view that persists no taps would swallow the first tap in the sheet's
        // name field to put the keyboard away.
        keyboardShouldPersistTaps="handled"
        // The page turns at the ends, so the content never bounces past them.
        bounces={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={(event: LayoutChangeEvent) => {
          viewport.current = event.nativeEvent.layout.height;
          measure();
          show();
          onLayout?.(event);
          onScrolledTo?.(viewport.current);
        }}
        onScrollBeginDrag={() => {
          holdRest('scroll', true);
        }}
        onScrollEndDrag={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          holdRest('scroll', false);
          onScrolledTo?.(reachOf(event));
        }}
        onMomentumScrollBegin={() => {
          holdRest('scroll', true);
        }}
        onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          holdRest('scroll', false);
          onScrolledTo?.(reachOf(event));
        }}
        onContentSizeChange={(width: number, height: number) => {
          content.current = height;
          measure();
          onContentSizeChange?.(width, height);
        }}
        contentContainerStyle={contentContainerStyle}
      >
        {children}
      </AnimatedScrollView>
    </NestScrollContext>
  );
}
