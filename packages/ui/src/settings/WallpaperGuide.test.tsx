import { EditionProvider, WallpaperGuide } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';

import { testStrings } from '../test-strings';
import { wallpaperGuide } from '../tokens';

const strings = testStrings({
  back: 'Back',
  settings: {
    wallpaper: {
      title: 'Wallpaper',
      intro: { title: 'A new Word each morning', text: 'It takes Shortcuts.', start: 'Show me' },
      steps: [
        ['Set a photo on the lock screen.'],
        [
          'Tap',
          { icon: 'plus', spoken: 'plus' },
          'and add a',
          { button: 'Time of Day' },
          '. Done.',
        ],
      ],
      progress: '{n} of {total}',
      progressLabel: 'Step {n} of {total}',
      next: 'Next',
      openShortcuts: 'Open Shortcuts',
      openShortcutsFailed: 'Could not open Shortcuts.',
      check: { title: 'Look it over', items: ['The time is set'], done: 'Done' },
    },
  },
});

async function renderGuide() {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <WallpaperGuide
        testID="guide"
        wallpaper={({ meaningShown }) => meaningShown && <Text>Its meaning</Text>}
        clock={{ day: 'Sunday, 27 December', time: '20:30' }}
        onOpenShortcuts={() => undefined}
        onClose={() => undefined}
      />
    </EditionProvider>,
  );
  await pass(0);
}

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

/** Lets the given milliseconds pass on the faked timers. */
async function pass(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
}

/** How far the bubble is in: its opacity and its scale, each from 0 to 1. */
function bubble() {
  const style = getAnimatedStyle(screen.getByTestId('guide-bubble')) as {
    opacity: number;
    transform: [{ scale: number }];
  };
  return { opacity: style.opacity, scale: style.transform[0].scale };
}

describe('WallpaperGuide', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps a button of Shortcuts on one line with a short word before it and the punctuation after', async () => {
    await renderGuide();
    await press('Show me');
    await press('Next');

    // The button is the label's box, and the box around it holds what cannot wrap apart.
    const whole = screen.getByText('Time of Day').parent?.parent;
    if (!whole) throw new Error('The button stands in no box');
    expect(within(whole).getByText('a')).toBeOnTheScreen();
    expect(within(whole).getByText('.')).toBeOnTheScreen();
    expect(within(whole).queryByText('Done.')).toBeNull();
    // Each stands once, with its button and not also in the words around it.
    expect(screen.getAllByText('a')).toHaveLength(1);
    expect(screen.getByText('Done.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tap plus and add a Time of Day. Done.')).toBeOnTheScreen();
  });

  it('moves the drawn lock screen up when the panel would cover its headword', async () => {
    await renderGuide();
    const hidden = { includeHiddenElements: true };
    const { width, height } = Dimensions.get('window');
    const wordEnd = width * wallpaperGuide.intro.wordEnd;
    const layPanel = (panel: number) =>
      fireEvent(screen.getByTestId('guide-panel'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width, height: panel } },
      });

    await layPanel(height * 0.2);
    expect(screen.getByTestId('guide-lock-screen', hidden)).toHaveStyle({ top: -0 });
    expect(screen.getByText('Its meaning', hidden)).toBeTruthy();

    await layPanel(height - wordEnd + 100);
    expect(screen.getByTestId('guide-lock-screen', hidden)).toHaveStyle({ top: -100 });
    // The panel would cut the meaning, so it is left out; the clock still has its room.
    expect(screen.queryByText('Its meaning', hidden)).toBeNull();
    expect(screen.getByText('20:30', hidden)).toBeTruthy();

    // Higher still, the clock would run off the screen's top.
    await layPanel(height - wordEnd + 200);
    expect(screen.queryByText('20:30', hidden)).toBeNull();
  });

  it('starts VoiceOver at the number of a step once its bubble is in, and at the last heading', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    await renderGuide();
    expect(focus).not.toHaveBeenCalled();

    await press('Show me');
    expect(focus).not.toHaveBeenCalled();
    await pass(wallpaperGuide.bubble.grow * 2);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('header', { name: 'Step 1 of 2' })).toBeOnTheScreen();

    await press('Next');
    await pass(wallpaperGuide.bubble.grow * 2);
    await press('Next');
    await pass(wallpaperGuide.bubble.grow * 2);
    expect(focus).toHaveBeenCalledTimes(3);

    await press('Back');
    await pass(wallpaperGuide.bubble.grow * 2);
    await press('Back');
    await pass(wallpaperGuide.bubble.grow * 2);
    await press('Back');
    // Back on the first page it starts at its heading.
    expect(focus).toHaveBeenCalledTimes(6);
  });

  it('grows the bubble out of its tail at each step', async () => {
    await renderGuide();
    await press('Show me');
    await pass(wallpaperGuide.bubble.grow / 2);
    expect(bubble().opacity).toBe(1);
    expect(bubble().scale).toBeGreaterThan(0);
    expect(bubble().scale).toBeLessThan(1);
    await pass(wallpaperGuide.bubble.grow);
    expect(bubble()).toEqual({ opacity: 1, scale: 1 });

    await press('Next');
    expect(bubble().scale).toBeLessThan(1);
  });

  it('only fades the bubble in with Reduce Motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderGuide();
    await press('Show me');
    await pass(wallpaperGuide.bubble.fade / 2);
    expect(bubble().scale).toBe(1);
    expect(bubble().opacity).toBeGreaterThan(0);
    expect(bubble().opacity).toBeLessThan(1);
    await pass(wallpaperGuide.bubble.fade);
    expect(bubble()).toEqual({ opacity: 1, scale: 1 });
  });
});
