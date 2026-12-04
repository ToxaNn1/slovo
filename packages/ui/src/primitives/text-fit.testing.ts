import { fireEvent } from '@testing-library/react-native';

type Element = Parameters<typeof fireEvent>[0];

/**
 * The layouts a fitting text (`TextFit`) hears, fired by hand in tests: the
 * room it is drawn in, and the lines of its unseen measure.
 */

/** Lays the room of a fitting text out `width` wide (and `height` tall when given). */
export async function layOutRoom(room: Element, width: number, height?: number): Promise<void> {
  await fireEvent(room, 'layout', {
    nativeEvent: { layout: height === undefined ? { width } : { width, height } },
  });
}

/** Reports the lines of a fitting text's unseen measure as `widths` wide. */
export async function measureLines(measure: Element, widths: readonly number[]): Promise<void> {
  await fireEvent(measure, 'textLayout', {
    nativeEvent: { lines: widths.map((width) => ({ width })) },
  });
}
