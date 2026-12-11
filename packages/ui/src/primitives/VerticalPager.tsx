'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useMemo, useState, type ReactNode, type Ref } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';

import { useReduceMotion } from '../providers/useReduceMotion';
import { PagerContext, type VerticalPagerHandle } from './VerticalPagerContext';
import { CROSS_FADE, TURN } from './VerticalPagerMotion';
import { VerticalPagerPage } from './VerticalPagerPage';
import { useVerticalPagerPlace } from './use-vertical-pager-place';
import { useVerticalPagerSwipe } from './use-vertical-pager-swipe';
import { useVerticalPagerTurnActions } from './use-vertical-pager-turn-actions';
import { useVerticalPagerTurns } from './use-vertical-pager-turns';

export type { VerticalPagerHandle } from './VerticalPagerContext';
export { PagerScrollView } from './VerticalPagerScrollView';

export interface VerticalPagerProps<Item> {
  /**
   * The pages in order. Pages change or join after the current one; when the
   * current page or one before it changes, `showPage` keeps the page on screen.
   * With `pageKey`, the pager follows the page on screen itself when pages
   * before it leave while it rests.
   */
  readonly items: readonly Item[];
  readonly renderPage: (item: Item, index: number) => ReactNode;
  /**
   * What an item's page is known by, so a page that moves to another index,
   * as when a page before it leaves, stays drawn as it is. Without it a page
   * is known by its index.
   */
  readonly pageKey?: (item: Item) => string;
  /** The page shown first. */
  readonly initialIndex?: number;
  /**
   * The height the pager will fill, such as the window's for a pager over the
   * whole screen: it draws its pages at it in its first frame, so the screen
   * never paints without them while it waits to be laid out. The measured
   * height takes over once it is. Without it the pages wait for the layout.
   */
  readonly expectedHeight?: number;
  /**
   * Called as soon as a swipe or `turnTo` heads for another page, while that
   * page still moves in, so the next swipe can follow on from it. Keep it
   * light: what a turn sets off goes into `onIndexSettled`. The undo toast
   * of the page turned from closes as the turn starts.
   */
  readonly onIndexChange?: (index: number) => void;
  /**
   * Called for each page a swipe or `turnTo` headed for, in order, once the
   * screen comes to rest (or the pager leaves, or `showPage` jumps), so the
   * work a turn sets off never runs in the motion (27.11 pass).
   */
  readonly onIndexSettled?: (index: number) => void;
  /**
   * The names of the VoiceOver actions that turn to the next and the previous
   * page, in the Edition's language. Pages offer them through
   * `useFeedPage().turnActions`.
   */
  readonly turnActionLabels?: { readonly next: string; readonly previous: string };
  readonly testID?: string;
  readonly ref?: Ref<VerticalPagerHandle>;
}

/**
 * Full-screen pages stacked vertically: swipe up for the next page, down for
 * the one before. It snaps one page per swipe and draws only the pages next
 * to the current one and those a swipe passes. A page taller than the screen puts its content in a
 * `PagerScrollView`: a swipe then scrolls it, and turns the page only once the
 * content is scrolled to its end in that direction.
 */
export function VerticalPager<Item>({
  items,
  renderPage,
  pageKey,
  initialIndex = 0,
  expectedHeight = 0,
  onIndexChange,
  onIndexSettled,
  turnActionLabels,
  testID,
  ref,
}: VerticalPagerProps<Item>) {
  const reduceMotion = useReduceMotion();
  const motion = reduceMotion ? CROSS_FADE : TURN;
  const [height, setHeight] = useState(expectedHeight);
  const place = useVerticalPagerPlace(items, pageKey, initialIndex);
  const { index, nearest, rested, keys, takenInPlace, position, turnedTo, settled } = place;
  const turns = useVerticalPagerTurns({
    place,
    items,
    motion,
    onIndexChange,
    onIndexSettled,
    ref,
  });
  const { turnActions, turnToNext, turnToNextOnUI } = useVerticalPagerTurnActions({
    place,
    turns,
    itemCount: items.length,
    motion,
    turnActionLabels,
  });
  const { pan, scrolls, turning, pageHeight, scrolled } = useVerticalPagerSwipe({
    place,
    turn: turns.turn,
    reduceMotion,
    testID,
  });
  const { turnToLasting } = turns;
  const pager = useMemo(
    () => ({
      pan,
      scrolls,
      turning,
      scrolled,
      turnedTo,
      settled,
      position,
      turnTo: turnToLasting,
    }),
    [pan, scrolls, turning, scrolled, turnedTo, settled, position, turnToLasting],
  );

  function onLayout(event: LayoutChangeEvent) {
    const measured = event.nativeEvent.layout.height;
    pageHeight.value = measured;
    setHeight(measured);
  }

  // The page at rest, its neighbours and the page after the next, ready to move
  // in, so a swipe on to the next page mounts no page in the middle of its
  // motion (27.11 pass); and while a swipe moves, the pages it passes on its way.
  // The pages a turn leaves behind go once the screen rests.
  const first = Math.max(Math.min(rested, index, nearest) - 1, 0);
  const visible = items.slice(first, Math.max(rested + 2, index + 1, nearest + 1) + 1);

  return (
    <PagerContext value={pager}>
      <GestureHandlerRootView style={styles.fill}>
        <GestureDetector gesture={pan}>
          <View testID={testID} style={styles.fill} onLayout={onLayout}>
            {height > 0 &&
              visible.map((item, offset) => (
                <VerticalPagerPage
                  key={keys[first + offset]}
                  came={item === takenInPlace?.item ? 'inPlace' : 'turn'}
                  index={first + offset}
                  phase={
                    first + offset === index
                      ? 'current'
                      : first + offset === rested
                        ? 'leaving'
                        : 'waiting'
                  }
                  turnActions={first + offset === index ? turnActions : undefined}
                  turnToNext={first + offset === index ? turnToNext : undefined}
                  turnToNextOnUI={first + offset === index ? turnToNextOnUI : undefined}
                  pager={pager}
                  height={height}
                  crossFade={reduceMotion}
                >
                  {renderPage(item, first + offset)}
                </VerticalPagerPage>
              ))}
          </View>
        </GestureDetector>
      </GestureHandlerRootView>
    </PagerContext>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
