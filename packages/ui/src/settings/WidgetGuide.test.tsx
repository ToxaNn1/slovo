import { EditionProvider, WidgetGuide } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';
import { typeRoles } from '../tokens';

const strings = testStrings({});

const STEPS = [
  { title: 'Hold an empty spot', hint: 'The icons start to jiggle.' },
  { title: 'Tap Edit, then Add Widget', hint: 'Find SLOVO and pick a size.' },
  { title: 'Tap the widget', hint: 'Pick its mode.' },
];

async function renderGuide() {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <WidgetGuide
        testID="guide"
        steps={STEPS}
        caption="Small · Medium"
        mode="ALL WORDS"
        lemma="word"
        definition="a short line"
      />
    </EditionProvider>,
  );
}

/** How far a step is in, from 0 (not yet) to 1 (in place). */
function shownOf(step: number): number {
  const style = getAnimatedStyle(screen.getByTestId(`guide-step-${String(step)}`)) as {
    opacity?: number;
  };
  return style.opacity ?? 1;
}

/** Lets the given milliseconds pass on the faked timers. */
async function pass(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe('WidgetGuide', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('draws the widgets at the sizes of their widget roles', async () => {
    await renderGuide();

    // The drawing is a picture VoiceOver skips, so its texts are hidden ones.
    const hidden = { includeHiddenElements: true };
    const small = screen.getByTestId('guide-drawing-small-word', hidden);
    const medium = screen.getByTestId('guide-drawing-medium-word', hidden);
    expect(small).toHaveStyle({ fontSize: typeRoles.widgetSmallLemma.size });
    expect(medium).toHaveStyle({ fontSize: typeRoles.widgetLemma.size });
    const modes = ['small', 'medium'].map((size) =>
      screen.getByTestId(`guide-drawing-${size}-mode`, hidden),
    );
    for (const mode of modes) expect(mode).toHaveTextContent('ALL WORDS');
    for (const mode of modes) expect(mode).toHaveStyle({ fontSize: typeRoles.widgetMode.size });
  });

  it('measures a long Word to fit its line, as the widget does, never by the native shrink iOS lets run to a few points', async () => {
    await renderGuide();

    for (const size of ['small', 'medium']) {
      const word = screen.getByTestId(`guide-drawing-${size}-word`, { includeHiddenElements: true });
      expect(word.props['adjustsFontSizeToFit']).toBeFalsy();
      expect(word.props['numberOfLines']).toBe(1);
    }
  });

  it('numbers the steps, which VoiceOver reads with their hints', async () => {
    await renderGuide();

    expect(screen.getByLabelText('1. Hold an empty spot. The icons start to jiggle.')).toBeTruthy();
    expect(screen.getByLabelText('3. Tap the widget. Pick its mode.')).toBeTruthy();
  });

  it('brings the steps in one after another', async () => {
    await renderGuide();
    await pass(500);

    expect([1, 2, 3].map(shownOf)).toEqual([1, 0, 0]);

    await pass(1700);

    expect([1, 2, 3].map(shownOf)).toEqual([1, 1, 1]);
  });

  it('brings each step in within 300 ms', async () => {
    await renderGuide();
    await pass(150);

    expect(shownOf(1)).toBeGreaterThan(0);
    expect(shownOf(1)).toBeLessThan(1);

    await pass(150);

    expect(shownOf(1)).toBe(1);
  });

  it('shows every step still, at once, with Reduce Motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderGuide();
    await pass(0);

    expect([1, 2, 3].map(shownOf)).toEqual([1, 1, 1]);
  });
});
