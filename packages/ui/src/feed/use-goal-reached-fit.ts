'use no memo';
// Kept out of the React Compiler with the card it sizes.

import { useState } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';

import { goalReachedCard as card } from '../tokens';
import { boxScale } from '../primitives/TextFit';

/**
 * How the card fits its page: its measured size, and the scale its content is
 * drawn at. The content is no larger than the board's, no wider than the
 * card, and its measured head and foot with the padding no taller than it.
 */
export function useGoalReachedFit() {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [head, setHead] = useState<number>();
  const [foot, setFoot] = useState<number>();
  const scale =
    size === undefined
      ? 1
      : boxScale(size, {
          width: card.width,
          height:
            head === undefined || foot === undefined
              ? 0
              : card.padding.top + head + foot + card.padding.bottom,
        });
  // The content is laid out at the board's card width, or wider on a page
  // taller than the board's, and drawn at the scale that fits it to the page.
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
    drawn,
    corners: { borderRadius: card.radius * scale },
    onCardLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      setSize({ width: layout.width, height: layout.height });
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
});
