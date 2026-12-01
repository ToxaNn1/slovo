import { coreTokens, EditionProvider, NewLevelScreen, TokensProvider } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

import { testStrings } from '../test-strings';

/** The phone the board is drawn on, with its notch and home indicator. */
const board: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
/** The smallest phone: iPhone SE (3rd generation). */
const small: Metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

async function renderScreen(
  onClose = jest.fn(),
  mascot?: (width: number) => ReactNode,
  on: Metrics = board,
) {
  await render(
    <SafeAreaProvider initialMetrics={on}>
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <NewLevelScreen
            level={4}
            kicker="LEVEL"
            title="Level 4 — Bookworm"
            line="A new Level! Keep it up."
            doneLabel="DONE"
            onClose={onClose}
            {...(mascot === undefined ? {} : { mascot })}
          />
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
  return onClose;
}

/** The landing number's opacity, scale and turn in degrees. */
function numberPose() {
  const style = getAnimatedStyle(screen.getByTestId('new-level-number'));
  const steps: readonly object[] = Array.isArray(style.transform) ? style.transform : [];
  let scale = 1;
  let turn = 0;
  for (const step of steps) {
    if ('scale' in step && typeof step.scale === 'number') scale = step.scale;
    if ('rotate' in step && typeof step.rotate === 'string') turn = Number.parseFloat(step.rotate);
  }
  const opacity = typeof style.opacity === 'number' ? style.opacity : 1;
  return { opacity, scale, turn };
}

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('NewLevelScreen (board 10, the new Level)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows the kicker, the number, the title and the line under the title', async () => {
    await renderScreen();
    const ground = screen.getByTestId('new-level');

    expect(within(ground).getByText('LEVEL')).toBeOnTheScreen();
    expect(within(ground).getByText('4')).toBeOnTheScreen();
    expect(within(ground).getByRole('header', { name: 'Level 4 — Bookworm' })).toBeOnTheScreen();
    expect(within(ground).getByTestId('new-level-line')).toHaveTextContent(
      'A new Level! Keep it up.',
    );
  });

  it('draws the kicker small in a corner, not as a giant word the number overlaps', async () => {
    await renderScreen();

    expect(screen.getByText('LEVEL')).not.toHaveProp('adjustsFontSizeToFit', true);
    expect(screen.getByText('LEVEL')).toHaveStyle({ position: 'absolute', fontSize: 44 });
  });

  it('closes on its button', async () => {
    const onClose = await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'DONE' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lands the number as slStamp on the board: hidden for .2 s, .92× at 70 %, at rest at .8 s', async () => {
    await renderScreen();

    await advance(150);
    expect(numberPose()).toEqual({ opacity: 0, scale: 3, turn: -26 });

    // 70 % of the 600 ms landing after the 200 ms wait.
    await advance(200 + 420 - 150);
    const pressed = numberPose();
    expect(pressed.opacity).toBeCloseTo(1, 1);
    expect(pressed.scale).toBeCloseTo(0.92, 1);
    expect(pressed.turn).toBeCloseTo(-8, 0);

    await advance(400);
    expect(numberPose()).toEqual({ opacity: 1, scale: 1, turn: -8 });
  });

  it('under Reduce Motion fades the number in at rest, turned as the board', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderScreen();

    await advance(1000);
    expect(numberPose()).toEqual({ opacity: 1, scale: 1, turn: -8 });
  });

  it('draws its Mascot 120 points wide, as the board', async () => {
    await renderScreen(jest.fn(), (width) => <View testID="figure" style={{ width }} />);

    expect(screen.getByTestId('figure')).toHaveStyle({ width: 120 });
  });

  /** A style value of the view or text with `testID`, flattened. */
  function styleOf(testID: string): Record<string, unknown> {
    const flat: unknown = StyleSheet.flatten(screen.getByTestId(testID).props['style']);
    return typeof flat === 'object' && flat !== null ? { ...flat } : {};
  }

  it("keeps the board's gaps, number and Mascot on the board's phone", async () => {
    await renderScreen(jest.fn(), (width) => <View testID="figure" style={{ width }} />);

    expect(styleOf('new-level')).toMatchObject({ paddingTop: 120, paddingBottom: 40 });
    expect(screen.getByText('4')).toHaveStyle({ fontSize: 220, lineHeight: 198 });
    expect(screen.getByTestId('figure')).toHaveStyle({ width: 120 });
  });

  // Owner check §7 (iPhone SE, 375 × 667): «ГОТОВО» ran under the bottom edge
  // and the Modal had no other way out.
  describe('on a phone shorter than the board', () => {
    it('pins its button under the content, which scrolls, so the button is never pushed off', async () => {
      await renderScreen(jest.fn(), (width) => <View testID="figure" style={{ width }} />, small);

      const content = screen.getByTestId('new-level-content');
      expect(within(content).getByText('4')).toBeOnTheScreen();
      expect(within(content).getByTestId('figure')).toBeOnTheScreen();
      expect(within(content).queryByTestId('new-level-done')).toBeNull();
      expect(
        within(screen.getByTestId('new-level')).getByTestId('new-level-done'),
      ).toBeOnTheScreen();
    });

    it('draws its gaps, number and Mascot smaller by the ratio of the heights', async () => {
      await renderScreen(jest.fn(), (width) => <View testID="figure" style={{ width }} />, small);
      const fit = 667 / 844;

      expect(styleOf('new-level')).toMatchObject({
        paddingTop: Math.round(120 * fit),
        paddingBottom: Math.round(40 * fit),
      });
      expect(styleOf('new-level-number')['marginTop']).toBe(Math.round(96 * fit));
      expect(screen.getByText('4')).toHaveStyle({
        fontSize: Math.round(220 * fit),
        lineHeight: Math.round(198 * fit),
      });
      expect(screen.getByTestId('figure')).toHaveStyle({ width: Math.round(120 * fit) });
    });

    it('keeps its button above a home indicator taller than its bottom gap', async () => {
      await renderScreen(jest.fn(), undefined, {
        ...small,
        insets: { ...small.insets, bottom: 48 },
      });

      expect(styleOf('new-level')['paddingBottom']).toBe(48);
    });
  });
});
