import { ReduceMotionProvider, ScreenEnter } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, StyleSheet, Text, type ViewStyle } from 'react-native';
import { phoneColumnWidth, screenEnter } from '@slovo/ui/tokens';
import { getAnimatedStyle } from 'react-native-reanimated';

async function renderScreen({
  focused,
  reduceMotion = false,
}: {
  focused: boolean;
  reduceMotion?: boolean;
}) {
  const shown = (isFocused: boolean) => (
    <ReduceMotionProvider reduceMotion={reduceMotion}>
      <ScreenEnter focused={isFocused} testID="feed">
        <Text>Feed</Text>
      </ScreenEnter>
    </ReduceMotionProvider>
  );
  const view = await render(shown(focused));
  await act(async () => {
    await Promise.resolve();
  });
  return { focus: (isFocused: boolean) => view.rerender(shown(isFocused)) };
}

interface Style {
  opacity?: number;
  transform?: { translateX?: number }[];
}

function styleOf(testID: string) {
  const style = getAnimatedStyle(screen.getByTestId(testID)) as Style;
  return {
    shift: style.transform?.find((step) => step.translateX !== undefined)?.translateX ?? 0,
    opacity: style.opacity ?? 1,
  };
}

async function wait(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe('ScreenEnter', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('slides the screen in under the wedge wipe when it gains focus', async () => {
    const { focus } = await renderScreen({ focused: false });
    const atStart = styleOf('feed-content').shift;
    expect(atStart).toBeGreaterThan(0);

    await focus(true);
    await wait(500);

    expect(screen.getByText('Feed')).toBeTruthy();
    expect(styleOf('feed-content').shift).toBeCloseTo(0);
    // The wipe has left the screen to the left.
    expect(styleOf('feed-wipe').shift).toBeLessThan(0);
  });

  it('shows the top right of the screen in its first frame, never only the cover', async () => {
    // The screen is as wide as the phone column it stands in (review 26.12).
    const width = Math.min(Dimensions.get('window').width, phoneColumnWidth);
    await renderScreen({ focused: true });

    // The cover's slanted edge already lies inside the screen at its top, so the
    // first frame drawn, also one held while the screen mounts, shows the
    // header's right end and the card under it (owner pass 08.12).
    expect(styleOf('feed-wipe').shift).toBeLessThan(-screenEnter.slant * width);
    expect(styleOf('feed-content').shift).toBeLessThan(screenEnter.shift);
  });

  it('covers the screen with a plain view and draws only the slanted edge', async () => {
    const width = Math.min(Dimensions.get('window').width, phoneColumnWidth);
    await renderScreen({ focused: true });

    // An Svg as large as the cover stalls the entrance on Android (31.12).
    const slant = screenEnter.slant * width;
    const edge = StyleSheet.flatten(
      screen.getByTestId('feed-wipe-edge').props['style'] as ViewStyle,
    );
    const body = StyleSheet.flatten(
      screen.getByTestId('feed-wipe-body').props['style'] as ViewStyle,
    );
    expect(edge?.width).toBeLessThanOrEqual(slant + 1);
    // The body ends inside the edge, so no gap shows between them.
    expect(body?.right).toBeLessThan(edge?.width as number);
    expect(body?.backgroundColor).toBeTruthy();
  });

  it('starts the fade under Reduce Motion from a screen already seen', async () => {
    await renderScreen({ focused: true, reduceMotion: true });

    expect(styleOf('feed-content').opacity).toBeGreaterThan(0);
  });

  it('enters again each time it gains focus', async () => {
    const { focus } = await renderScreen({ focused: true });
    await wait(500);
    await focus(false);
    await wait(0);

    expect(styleOf('feed-content').shift).toBeCloseTo((1 - screenEnter.start) * screenEnter.shift);
  });

  it('fades the screen in once, with no wipe or sweep, under Reduce Motion', async () => {
    const { focus } = await renderScreen({ focused: false, reduceMotion: true });
    expect(screen.queryByTestId('feed-wipe')).toBeNull();
    expect(screen.queryByTestId('feed-sweep')).toBeNull();
    expect(styleOf('feed-content').opacity).toBeLessThan(1);

    await focus(true);
    await wait(300);

    expect(styleOf('feed-content')).toEqual({ shift: 0, opacity: 1 });
  });
});
