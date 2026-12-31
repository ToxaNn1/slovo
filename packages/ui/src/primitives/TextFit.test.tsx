import { describe, expect, it } from '@jest/globals';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { layOutRoom, measureLines } from './text-fit.testing';
import {
  areaScale,
  boxScale,
  fitsHeight,
  fitsWidth,
  shrunkFontSize,
  UnseenMeasure,
  useShrinkSteps,
  useTextFit,
  widthScale,
} from './TextFit';

/** A line that fits its room, drawn as `useTextFit` and `UnseenMeasure` give it. */
function FittedLine({ text, fitFor = text }: { text: string; fitFor?: string }) {
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(fitFor);
  return (
    <View testID="room" onLayout={onRoomLayout}>
      <Text
        testID="line"
        style={{ fontSize: 20 * (scale ?? 1), opacity: scale === undefined ? 0 : 1 }}
      >
        {text}
      </Text>
      <UnseenMeasure>
        <Text testID="measure" onTextLayout={onMeasureLayout}>
          {text}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

const measure = () => screen.getByTestId('measure', { includeHiddenElements: true });

describe('shrunkFontSize', () => {
  it('never draws under a pixel, for Android closes the app on a font size of 0', () => {
    expect(Math.ceil(shrunkFontSize(26, 0.001, 2) * 2)).toBe(1);
  });

  it('draws a shrunk text a whole pixel smaller on Android, where it is drawn rounded up', () => {
    // 12 pt at 0.961 is 23.06 px, which Android draws at 24, its full size (#2869).
    const size = shrunkFontSize(12, 0.961, 2);
    expect(Math.ceil(size * 2)).toBe(23);
    expect(size).toBeLessThanOrEqual(12 * 0.961);
  });

  it('never lands above the pixel it rounds down to, at any density', () => {
    for (const pixelsPerPoint of [1.5, 2, 2.625, 3, 3.5]) {
      for (const scale of [0.5, 0.73, 0.9, 0.97, 0.999]) {
        const size = shrunkFontSize(17, scale, pixelsPerPoint);
        expect(Math.ceil(size * pixelsPerPoint)).toBeLessThanOrEqual(17 * scale * pixelsPerPoint);
      }
    }
  });

  it('keeps a text at its full size, and any size on iOS, as given', () => {
    expect(shrunkFontSize(12, 1, 2)).toBe(12);
    expect(shrunkFontSize(12, 0.961, undefined)).toBeCloseTo(11.532);
  });
});

describe('widthScale', () => {
  it('keeps a line that fits its room at full size', () => {
    expect(widthScale(150, 150)).toBe(1);
    expect(widthScale(150, 80)).toBe(1);
  });

  it('shrinks a line wider than its room to a point under it', () => {
    expect(widthScale(151, 300)).toBe(0.5);
  });
});

describe('fitsWidth', () => {
  it('needs a point to spare', () => {
    expect(fitsWidth(150, 151)).toBe(true);
    expect(fitsWidth(150.5, 151)).toBe(false);
  });
});

describe('fitsHeight', () => {
  it('lets a measure round half a point past its room', () => {
    expect(fitsHeight(100.5, 100)).toBe(true);
    expect(fitsHeight(100.6, 100)).toBe(false);
  });
});

describe('boxScale', () => {
  it('fits content into its room by the tighter side, never above full size', () => {
    expect(boxScale({ width: 300, height: 600 }, { width: 200, height: 400 })).toBe(1);
    expect(boxScale({ width: 150, height: 600 }, { width: 300, height: 400 })).toBe(0.5);
    expect(boxScale({ width: 300, height: 100 }, { width: 300, height: 400 })).toBe(0.25);
  });

  it('is not limited by a side not measured yet', () => {
    expect(boxScale({ width: 150, height: 100 }, { width: 300, height: 0 })).toBe(0.5);
  });
});

describe('areaScale', () => {
  const clue = { padding: 10, floor: 0.4, margin: 0.95, scale: 1 };

  it('keeps the scale while the text fits, or before its room is known', () => {
    expect(areaScale({ ...clue, measured: 100, room: 100 })).toBe(1);
    expect(areaScale({ ...clue, measured: 100, room: undefined })).toBe(1);
  });

  it('shrinks by the square root of the share of the area missing', () => {
    // 40 of text in 10 of room: a quarter of the area, half the scale.
    expect(areaScale({ ...clue, measured: 50, room: 20 })).toBeCloseTo(0.5 * 0.95);
  });

  it('never goes under its floor, nor shrinks from it', () => {
    expect(areaScale({ ...clue, measured: 1010, room: 20 })).toBe(0.4);
    expect(areaScale({ ...clue, scale: 0.4, measured: 50, room: 20 })).toBe(0.4);
  });
});

describe('useShrinkSteps', () => {
  it('steps down while what it draws does not fit, down to its floor', async () => {
    const { result } = await renderHook(() => useShrinkSteps(0.9));
    await act(() => {
      result.current[1](1, false);
    });
    expect(result.current[0]).toBe(0.95);
    await act(() => {
      result.current[1](0.95, false);
    });
    await act(() => {
      result.current[1](0.9, false);
    });
    expect(result.current[0]).toBe(0.9);
  });

  it('stays at a scale that fits, and steps once for a stale measure', async () => {
    const { result } = await renderHook(() => useShrinkSteps(0.5));
    await act(() => {
      result.current[1](1, true);
    });
    expect(result.current[0]).toBe(1);
    await act(() => {
      result.current[1](1, false);
      result.current[1](1, false);
    });
    expect(result.current[0]).toBe(0.95);
  });
  it('is settled once what it draws fits at its scale, or once it is at its floor', async () => {
    const { result } = await renderHook(() => useShrinkSteps(0.9));
    expect(result.current[2]).toBe(false);
    await act(() => {
      result.current[1](1, false);
    });
    expect(result.current[2]).toBe(false);
    await act(() => {
      result.current[1](0.95, true);
    });
    expect(result.current[2]).toBe(true);
    // A stale measure of a scale it has left settles nothing.
    await act(() => {
      result.current[1](0.95, false);
    });
    expect(result.current[0]).toBe(0.9);
    expect(result.current[2]).toBe(false);
    await act(() => {
      result.current[1](1, true);
    });
    expect(result.current[2]).toBe(false);
    await act(() => {
      result.current[1](0.9, false);
    });
    expect(result.current[2]).toBe(true);
  });
});

describe('useTextFit', () => {
  it('keeps the text hidden until its room and its measure are known', async () => {
    await render(<FittedLine text="harbour" />);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 0 });
    await layOutRoom(screen.getByTestId('room'), 151);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 0 });
    await measureLines(measure(), [300]);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 1, fontSize: 10 });
  });

  it('draws a line that fits its room at full size', async () => {
    await render(<FittedLine text="harbour" />);
    await layOutRoom(screen.getByTestId('room'), 151);
    await measureLines(measure(), [90, 151]);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 1, fontSize: 20 });
  });

  it('never scales a text away for a room not laid out yet', async () => {
    await render(<FittedLine text="harbour" />);
    await layOutRoom(screen.getByTestId('room'), 151);
    await layOutRoom(screen.getByTestId('room'), 0);
    await measureLines(measure(), [300]);
    expect(screen.getByTestId('line')).toHaveStyle({ fontSize: 10 });
  });

  it('passes over a measure taken for what the text was before', async () => {
    await render(<FittedLine text="harbour" />);
    await layOutRoom(screen.getByTestId('room'), 151);
    await measureLines(measure(), [300]);
    await screen.rerender(<FittedLine text="harbour master" />);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 0 });
    await measureLines(measure(), [600]);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 1, fontSize: 5 });
  });

  it('settles a text with no lines at full size', async () => {
    await render(<FittedLine text="" />);
    await layOutRoom(screen.getByTestId('room'), 151);
    await measureLines(measure(), []);
    expect(screen.getByTestId('line')).toHaveStyle({ opacity: 1, fontSize: 20 });
  });

  it('keeps its measure unseen, untouchable and out of VoiceOver', async () => {
    await render(<FittedLine text="harbour" />);
    expect(screen.queryByTestId('measure')).toBeNull();
    expect(measure().parent).toHaveStyle({ position: 'absolute', opacity: 0 });
  });
});
