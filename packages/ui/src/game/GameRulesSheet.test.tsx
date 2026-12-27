import {
  coreTokens,
  EditionProvider,
  GameRulesSheet,
  ReduceMotionProvider,
  TokensProvider,
  type GameRule,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const rules: readonly GameRule[] = [
  { text: '60 seconds.', picture: { kind: 'timeWithoutLives', seconds: 60 } },
  { text: 'Pick the word.', picture: { kind: 'pickedWord' } },
  { text: 'A mistake takes 3 seconds.', picture: { kind: 'timeLost', label: '−3 s' } },
];

async function renderRules(
  visible = true,
  shown = rules,
  {
    colorScheme = 'light',
    calmer = false,
  }: { colorScheme?: 'light' | 'dark'; calmer?: boolean } = {},
) {
  const onStart = jest.fn();
  const onClose = jest.fn();
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <ReduceMotionProvider reduceMotion={calmer}>
            <GameRulesSheet
              visible={visible}
              title="How to play"
              rules={shown}
              start="Start"
              onStart={onStart}
              onClose={onClose}
              onDismissed={jest.fn()}
            />
          </ReduceMotionProvider>
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
  return { onStart, onClose, unmount: () => view.unmount() };
}

describe('GameRulesSheet', () => {
  it('shows the rules in order under their title, and its button starts the Game', async () => {
    const { onStart, onClose } = await renderRules();

    expect(screen.getByRole('header', { name: 'How to play' })).toBeOnTheScreen();
    expect(
      screen
        .getAllByText(/^(60 seconds|Pick the word|A mistake takes 3 seconds)\.$/)
        .map((line) => String(line.props['children']).replace(/\s/gu, ' ')),
    ).toEqual(rules.map(({ text }) => text));

    await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a tap outside without starting', async () => {
    const { onStart, onClose } = await renderRules();

    await fireEvent.press(screen.getByTestId('game-rules-scrim', { includeHiddenElements: true }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('shows nothing until it opens', async () => {
    await renderRules(false);
    expect(screen.queryByText('How to play')).toBeNull();
  });

  it('draws each rule its picture beside it, which VoiceOver skips', async () => {
    await renderRules();

    const picture = (index: number) =>
      within(
        screen.getByTestId(`game-rule-${String(index)}-picture`, { includeHiddenElements: true }),
      );
    expect(picture(0).getByText('60', { includeHiddenElements: true })).toBeTruthy();
    expect(
      picture(1).getByTestId('game-rule-picked', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(picture(2).getByText('−3 s', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('60')).toBeNull();
    expect(screen.queryByText('−3 s')).toBeNull();
  });

  it('shows a rule without a picture by its line alone', async () => {
    await renderRules(true, [{ text: 'Three Lives.' }]);

    expect(screen.getByText('Three Lives.')).toBeOnTheScreen();
    expect(screen.queryByTestId('game-rule-0-picture', { includeHiddenElements: true })).toBeNull();
  });

  const styleOf = (testID: string) =>
    StyleSheet.flatten(
      screen.getByTestId(testID, { includeHiddenElements: true }).props['style'],
    ) as { width?: number; height?: number };
  const lineSize = () =>
    (
      StyleSheet.flatten(screen.getByText('Pick the word.').props['style']) as {
        fontSize?: number;
      }
    ).fontSize;

  it('takes the board’s smaller pictures and lines on an iPhone SE', async () => {
    const window = Dimensions.get('window');
    try {
      Dimensions.set({ window: { ...window, height: 956 } });
      const { unmount } = await renderRules();
      expect(styleOf('game-rule-0-picture')).toMatchObject({ width: 136, height: 112 });
      expect(lineSize()).toBe(20);
      await unmount();

      Dimensions.set({ window: { ...window, height: 667 } });
      const small = await renderRules();
      expect(styleOf('game-rule-0-picture')).toMatchObject({ width: 112, height: 84 });
      expect(lineSize()).toBe(17);
      await small.unmount();
    } finally {
      Dimensions.set({ window });
    }
  });

  it.each(['light', 'dark'] as const)(
    'inks its title plate in the ink of the %s Theme',
    async (colorScheme) => {
      await renderRules(true, rules, { colorScheme });

      expect(screen.getByRole('header', { name: 'How to play' })).toHaveStyle({
        backgroundColor: coreTokens.colors[colorScheme].ink,
        color: coreTokens.colors[colorScheme].background,
      });
    },
  );

  describe('its pictures', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    const pass = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });
    /** The value the picture's moving part has of one transform now, to two places. */
    const now = (testID: string, transform: 'scale' | 'scaleX' | 'translateX') => {
      const { transform: parts = [] } = getAnimatedStyle(
        screen.getByTestId(testID, { includeHiddenElements: true }),
      ) as { transform?: Record<string, number>[] };
      const value = parts.find((part) => transform in part)?.[transform];
      return value === undefined ? undefined : Math.round(value * 100) / 100;
    };
    const frame = () => ({
      time: now('game-rule-time-left', 'scaleX'),
      picked: now('game-rule-picked', 'scale'),
      lost: now('game-rule-time-lost', 'translateX'),
    });
    const open = async (reduceMotion: boolean, calmer = false) => {
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduceMotion);
      await renderRules(true, rules, { calmer });
      await pass(0);
    };

    it('empty the time in 4 s, pulse the right answer and shake the lost time every 2 s, over and over', async () => {
      await open(false);

      await pass(1_100);
      const early = frame();
      expect(early.time).toBeCloseTo(0.725, 1);
      expect(early.picked).toBeCloseTo(1.08, 1);
      expect(early.picked).toBeGreaterThan(1);
      await pass(60);
      expect(frame().lost).toBeLessThan(-4);

      await pass(2_000);
      expect(frame().time).toBeCloseTo(0.21, 1);
      expect(frame().lost).toBeLessThan(-4);
      // The time is full again after its 4 s.
      await pass(1_100);
      expect(frame().time).toBeGreaterThan(0.85);
    });

    it.each([
      ['the system’s Reduce Motion', true, false],
      ['the app’s «Менше руху»', false, true],
    ])('stand still under %s', async (_name, system, calmer) => {
      await open(system, calmer);

      const still = { time: 0.64, picked: 1, lost: 0 };
      expect(frame()).toEqual(still);
      await pass(1_160);
      expect(frame()).toEqual(still);
    });
  });
});
