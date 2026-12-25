import { EditionProvider, GameTimer } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';

const texts = {
  remaining: (seconds: number) => `${String(seconds)} seconds left`,
  shown: (seconds: number) => `${String(seconds)} s`,
  lostSpoken: (seconds: number) => `minus ${String(seconds)} seconds`,
  lostShown: (seconds: number) => `−${String(seconds)} s`,
};

function Timer({
  remainingMs,
  running = false,
  lost,
  fresh = false,
  totalMs = 60_000,
}: {
  remainingMs: number;
  totalMs?: number;
  running?: boolean;
  lost?: { ms: number; round: number };
  fresh?: boolean;
}) {
  return (
    <EditionProvider edition={{ locale: 'uk' }} strings={testStrings({})}>
      <GameTimer
        remainingMs={remainingMs}
        totalMs={totalMs}
        running={running}
        lost={lost}
        texts={fresh ? { ...texts, lostSpoken: (seconds) => texts.lostSpoken(seconds) } : texts}
        testID="timer"
      />
    </EditionProvider>
  );
}

describe('GameTimer', () => {
  /** What VoiceOver was told, in order; a queued text ends with «(queued)», as it waits for the one before. */
  let announced: string[];
  beforeEach(() => {
    announced = [];
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((text) => {
      announced.push(text);
    });
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((text, { queue }) => {
        announced.push(queue === true ? `${text} (queued)` : text);
      });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the whole seconds left, counted up, and reads them by name', async () => {
    await render(<Timer remainingMs={39_200} />);

    expect(screen.getByText('40 s')).toBeTruthy();
    expect(screen.getByLabelText('40 seconds left')).toBeTruthy();
  });

  it('shows the time a mistake took and reads it once a mistake', async () => {
    const view = await render(<Timer remainingMs={40_000} lost={{ ms: 3000, round: 4 }} />);
    // Drawn again with new texts, as the header draws them each time.
    await view.rerender(<Timer remainingMs={39_000} lost={{ ms: 3000, round: 4 }} fresh />);

    expect(screen.getByText('−3 s')).toBeTruthy();
    expect(announced).toEqual(['minus 3 seconds']);

    await view.rerender(<Timer remainingMs={39_000} />);
    expect(screen.queryByText('−3 s')).toBeNull();

    await view.rerender(<Timer remainingMs={36_000} lost={{ ms: 3000, round: 6 }} />);
    expect(announced).toEqual(['minus 3 seconds', 'minus 3 seconds']);
  });

  // Review 25.12: 41 → 38 told both at once, and the time left cut the mistake's off.
  it('reads the time left after the time a mistake took, not over it, when the mistake passes a ten', async () => {
    const view = await render(<Timer remainingMs={41_000} />);
    await view.rerender(<Timer remainingMs={38_000} lost={{ ms: 3000, round: 4 }} />);

    expect(announced).toEqual(['minus 3 seconds', '38 seconds left (queued)']);
  });

  it('never shows less than none', async () => {
    await render(<Timer remainingMs={-300} />);

    expect(screen.getByText('0 s')).toBeTruthy();
  });

  it('announces the time left as each ten seconds pass, and only then', async () => {
    const view = await render(<Timer remainingMs={60_000} />);
    for (let ms = 59_500; ms >= 0; ms -= 500) await view.rerender(<Timer remainingMs={ms} />);

    expect(announced).toEqual([
      '50 seconds left (queued)',
      '40 seconds left (queued)',
      '30 seconds left (queued)',
      '20 seconds left (queued)',
      '10 seconds left (queued)',
    ]);
  });

  it('announces once when a jump skips a ten, and not again as the same time is drawn', async () => {
    const view = await render(<Timer remainingMs={42_000} />);
    await view.rerender(<Timer remainingMs={38_000} />);
    await view.rerender(<Timer remainingMs={38_000} />);
    await view.rerender(<Timer remainingMs={37_500} />);

    expect(announced).toEqual(['38 seconds left (queued)']);
  });

  describe('its bar', () => {
    /** How much of the bar is left, 1 full and 0 empty. */
    const barLeft = () =>
      (getAnimatedStyle(screen.getByTestId('timer-left')) as { transform: [{ scaleX: number }] })
        .transform[0].scaleX;

    afterEach(() => {
      jest.useRealTimers();
    });

    it('stands at the share of the time left while the clock is paused', async () => {
      jest.useFakeTimers();
      await render(<Timer remainingMs={45_000} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });

      expect(barLeft()).toBeCloseTo(0.75);
    });

    it('empties on its own at the pace of the clock while it runs, with no new time drawn', async () => {
      // A short whole time keeps the frames the test steps through few (each 16 ms frame runs the
      // animation in JS), so it holds on a loaded machine; the pace it proves is the same share.
      jest.useFakeTimers();
      await render(<Timer remainingMs={1_000} totalMs={2_000} running />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500);
      });

      expect(barLeft()).toBeCloseTo(0.25, 1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500);
      });
      expect(barLeft()).toBe(0);
    });
  });
});
