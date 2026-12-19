'use no memo';
// Kept out of the React Compiler with the card it sizes.

import { useState } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';

import { goalReachedCard as card } from '../tokens';
import { boxScale } from '../primitives/TextFit';

/**
 * How the card fits its page: its size, and the scale its content is drawn
 * at. The content is no larger than the board's, no wider than the page, and
 * its measured head and foot with the padding no taller than it. The card
 * fills its page, or, with `fitContent`, is as tall as its content drawn at
 * that scale and no taller, so no empty room is left in it.
 */
export function useGoalReachedFit({ fitContent }: { fitContent: boolean }) {
  const [page, setPage] = useState<{ width: number; height: number }>();
  const [head, setHead] = useState<number>();
  const [foot, setFoot] = useState<number>();
  const content =
    head === undefined || foot === undefined
      ? undefined
      : card.padding.top + head + foot + card.padding.bottom;
  const scale =
    page === undefined ? 1 : boxScale(page, { width: card.width, height: content ?? 0 });
  const size =
    page === undefined
      ? undefined
      : {
          width: page.width,
          height:
            fitContent && content !== undefined
              ? Math.min(page.height, content * scale)
              : page.height,
        };
  // The content is laid out at the board's card width, or wider on a page
  // taller than the board's, and drawn at the scale that fits it to the card.
  const drawn =
    size === undefined
      ? styles.unsized
      : {
          width: size.width / scale,
          height: size.height / scale,
          transform: [{ scale }],
        };
  return {
    size,
    height: size?.height ?? 0,
    /** The card's own box: its height when it is no taller than its content, else its page. */
    box: fitContent && size !== undefined ? { height: size.height } : styles.page,
    drawn,
    corners: { borderRadius: card.radius * scale },
    onPageLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      setPage({ width: layout.width, height: layout.height });
    },
    onHeadLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      setHead(layout.height);
    },
    onFootLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      setFoot(layout.height);
    },
  };
}

const styles = StyleSheet.create({
  unsized: { right: 0, bottom: 0 },
  page: { flex: 1 },
});
