import type { Haptics } from '@slovo/core';
import {
  EditionProvider,
  GoalReachedCard,
  FeedGround,
  FeedPage,
  HapticsProvider,
  Mascot,
  ReduceMotionProvider,
} from '@slovo/ui';
import { goalReachedCard } from '@slovo/ui/tokens';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';

import { testStrings } from '../test-strings';

const strings = testStrings({
  feedNotices: {
    goalReached: {
      label: 'DAILY GOAL',
      plate: { one: '{count} / {count} WORD', other: '{count} / {count} WORDS' },
      title: 'Goal reached!',
      message: 'A new one tomorrow.',
      collected: 'TODAY YOU GOT',
      more: { one: '+ {count} more word', other: '+ {count} more words' },
      streak: { one: 'DAY IN A ROW', other: 'DAYS IN A ROW' },
      next: 'SCROLL ON',
    },
  },
});

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function renderFeed(
  {
    mascot = (width) => <Mascot state="celebrates" ground="accent" width={width} />,
    ...props
  }: {
    goal: number;
    words: readonly string[];
    streak: number | undefined;
    mascot?: (width: number) => ReactNode;
  },
  turnToNext: () => void = jest.fn(),
  reduceMotion = false,
) {
  await render(
    <ReduceMotionProvider reduceMotion={reduceMotion}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <FeedPage page={{ phase: 'current', inPager: true, turnToNext }}>
            <GoalReachedCard {...props} mascot={mascot} />
          </FeedPage>
        </HapticsProvider>
      </EditionProvider>
    </ReduceMotionProvider>,
  );
  // The system answers on Reduce Motion.
  await act(async () => {
    await Promise.resolve();
  });
}

interface Style {
  opacity?: number;
  transform?: Record<string, number | string>[];
}

/** How far the part stands from its place and how much of it shows. */
function pose(testID: string) {
  const style = getAnimatedStyle(screen.getByTestId(testID)) as Style;
  const step = (name: string) => {
    const value = style.transform?.find((one) => one[name] !== undefined)?.[name];
    return typeof value === 'number' ? value : 0;
  };
  return {
    opacity: style.opacity ?? 1,
    x: step('translateX'),
    y: step('translateY'),
    scale: style.transform?.some((one) => one['scale'] !== undefined) ? step('scale') : 1,
  };
}

const AT_REST = { opacity: 1, x: 0, y: 0, scale: 1 };

/** The board's goal-reached card is 382 points wide (XFeed f4). */
const BOARD_WIDTH = 382;
/** The card's padding over and under its content, from the board. */
const PADDING = 26 + 22;

async function layOut(testID: string, width: number, height: number) {
  await fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height } },
  });
}

/** The card's content as drawn: its laid-out size and the scale it is drawn at. */
function drawnContent() {
  const style = StyleSheet.flatten(screen.getByTestId('goal-reached-layout').props['style']) as {
    width: number;
    height: number;
    transform: { scale: number }[];
  };
  const scale = style.transform.find((one) => 'scale' in one)?.scale ?? 1;
  return { width: style.width, height: style.height, scale };
}

async function wait(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
}

// Owner 14.11, board XFeed f4: the goal-reached card.
describe('the goal-reached card', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('names the goal on its plate in the plural form of the number, the title, the line and the Streak', async () => {
    await renderFeed({ goal: 3, words: ['dawn', 'spark', 'skyline'], streak: 24 });
    expect(screen.getByText('DAILY GOAL')).toBeTruthy();
    expect(screen.getByText('3 / 3 WORDS')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Goal reached!' })).toBeTruthy();
    expect(screen.getByText('A new one tomorrow.')).toBeTruthy();
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText('DAYS IN A ROW')).toBeTruthy();
    expect(screen.getByTestId('mascot-celebrates')).toBeTruthy();
  });

  it('shows each Word Seen of a goal up to three', async () => {
    await renderFeed({ goal: 1, words: ['dawn'], streak: 1 });
    expect(screen.getByText('1 / 1 WORD')).toBeTruthy();
    expect(screen.getByText('TODAY YOU GOT')).toBeTruthy();
    expect(screen.getByText('dawn')).toBeTruthy();
    expect(screen.getByText('DAY IN A ROW')).toBeTruthy();
  });

  it('shows two Words and the rest as a count over a goal of three', async () => {
    await renderFeed({ goal: 25, words: ['dawn', 'spark', 'skyline'], streak: 5 });
    expect(screen.getByText('25 / 25 WORDS')).toBeTruthy();
    expect(screen.getByText('dawn')).toBeTruthy();
    expect(screen.getByText('spark')).toBeTruthy();
    expect(screen.queryByText('skyline')).toBeNull();
    expect(screen.getByText('+ 23 more words')).toBeTruthy();

    await renderFeed({ goal: 50, words: ['dawn', 'spark', 'skyline'], streak: 5 });
    expect(screen.getByText('50 / 50 WORDS')).toBeTruthy();
    expect(screen.getByText('+ 48 more words')).toBeTruthy();
  });

  it('shows no «today you got» line while no Word Seen today is left, as after History is cleared', async () => {
    await renderFeed({ goal: 25, words: [], streak: 5 });
    expect(screen.getByText('25 / 25 WORDS')).toBeTruthy();
    expect(screen.queryByText('TODAY YOU GOT')).toBeNull();
    expect(screen.queryByText(/more words/)).toBeNull();

    await renderFeed({ goal: 3, words: [], streak: 5 });
    expect(screen.queryByText('TODAY YOU GOT')).toBeNull();
  });

  it('draws the Mascot it is given, at the card’s width for it, and none when it is given none', async () => {
    const mascot = jest.fn((width: number) => (
      <Mascot state="celebrates" ground="accent" width={width} testID="given-mascot" />
    ));
    await renderFeed({ goal: 1, words: ['dawn'], streak: 1, mascot });
    expect(screen.getByTestId('given-mascot')).toBeTruthy();
    expect(mascot).toHaveBeenCalledWith(goalReachedCard.mascot);

    await renderFeed({ goal: 1, words: ['dawn'], streak: 1, mascot: () => null });
    expect(screen.queryByTestId('mascot-celebrates')).toBeNull();
    expect(screen.getByTestId('goal-reached-streak')).toBeTruthy();
  });

  it('names no Streak while the reader doesn’t see it', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: undefined });
    expect(screen.getByText('dawn')).toBeTruthy();
    expect(screen.queryByTestId('goal-reached-streak')).toBeNull();
  });

  it('names no Streak while the Streak is 0', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: 0 });
    expect(screen.queryByTestId('goal-reached-streak')).toBeNull();
    expect(screen.queryByText('DAYS IN A ROW')).toBeNull();
    expect(screen.getByTestId('goal-reached-mascot')).toBeTruthy();
  });

  it('turns to the next card on its button, as a swipe would', async () => {
    const turnToNext = jest.fn();
    await renderFeed({ goal: 3, words: ['dawn'], streak: 2 }, turnToNext);
    await fireEvent.press(screen.getByRole('button', { name: 'SCROLL ON' }));
    expect(turnToNext).toHaveBeenCalledTimes(1);
  });

  it('has no button outside the Feed’s pager, where there is no next card', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <GoalReachedCard
            goal={3}
            words={['a', 'b', 'c']}
            streak={undefined}
            mascot={() => null}
          />
        </HapticsProvider>
      </EditionProvider>,
    );

    expect(screen.getByText('Goal reached!', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'SCROLL ON', includeHiddenElements: true }),
    ).toBeNull();
  });

  it('sets its label level with the arrow on iOS, where the board’s CSS centres the tight line', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: 2 });
    const label = StyleSheet.flatten(screen.getByText('SCROLL ON').props['style']) as {
      transform?: { translateY?: number }[];
    };
    // Unbounded's ascent and descent, 1.24 em, centred in its 15 pt line: 1.8 pt.
    expect(label.transform).toEqual([{ translateY: 1.8 }]);
  });

  it('enters as the board draws it: the card rises in, then its title, each Word after the one before and the Mascot', async () => {
    await renderFeed({ goal: 3, words: ['dawn', 'spark', 'skyline'], streak: 4 });
    // Each plate slides in from its own width to its left.
    await fireEvent(screen.getByTestId('goal-reached-word-2'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 120, height: 40 } },
    });
    expect(pose('goal-reached-enter').y).toBeGreaterThan(0);
    expect(pose('goal-reached-title').opacity).toBe(0);
    expect(pose('goal-reached-word-0').opacity).toBe(0);
    expect(pose('goal-reached-mascot').opacity).toBe(0);
    expect(pose('goal-reached-button').opacity).toBe(0);

    await wait(700);
    expect(pose('goal-reached-enter')).toEqual(AT_REST);
    expect(pose('goal-reached-word-0').opacity).toBe(0);

    await wait(500);
    expect(pose('goal-reached-title')).toEqual(AT_REST);
    expect(pose('goal-reached-word-0').opacity).toBe(1);
    expect(pose('goal-reached-word-2').x).toBeLessThan(0);
    expect(pose('goal-reached-mascot').y).toBeGreaterThan(0);

    await wait(800);
    for (const part of ['word-2', 'mascot', 'streak', 'button']) {
      expect(pose(`goal-reached-${part}`)).toEqual(AT_REST);
    }
  });

  // A Feed page's card is the screen less its top safe area, the header rows
  // with the XP bar (80), the tab bar (56), its bottom safe area and the
  // page's room around the card (12 a side). Its head and foot are measured
  // as the board draws them with three Words and the Streak.
  it.each([
    ['a small phone (375×667)', 375 - 24, 667 - 20 - 80 - 56 - 12],
    ['a phone of 393×852', 393 - 24, 852 - 59 - 80 - 56 - 34 - 12],
  ])(
    'draws its whole content inside the Feed page of %s, laid out as the board’s card',
    async (_, width, height) => {
      await renderFeed({ goal: 3, words: ['dawn', 'spark', 'drizzle'], streak: 24 });
      await layOut('goal-reached', width, height);
      await layOut('goal-reached-head', BOARD_WIDTH - 44, 347);
      await layOut('goal-reached-foot', BOARD_WIDTH - 44, 189);

      const content = drawnContent();
      // Each word of the title breaks as on the board: never on a narrower card.
      expect(content.width).toBeGreaterThanOrEqual(BOARD_WIDTH);
      // The Mascot, the Streak and the button stand inside the page.
      expect(content.height).toBeGreaterThanOrEqual(PADDING + 347 + 189);
      expect(content.width * content.scale).toBeCloseTo(width);
      expect(content.height * content.scale).toBeCloseTo(height);
    },
  );

  // Spec #2747: after History is cleared the plates went, and the card kept
  // their room as an empty red block over the Mascot.
  it('is no taller than its content while no Word Seen today is left, in the middle of its page', async () => {
    const [width, height] = [393 - 24, 852 - 59 - 80 - 56 - 34 - 12];
    await renderFeed({ goal: 3, words: [], streak: 24 });
    await layOut('goal-reached', width, height);
    await layOut('goal-reached-head', BOARD_WIDTH - 44, 150);
    await layOut('goal-reached-foot', BOARD_WIDTH - 44, 189);

    const content = drawnContent();
    expect(content.height).toBeCloseTo(PADDING + 150 + 189);
    const card = StyleSheet.flatten(screen.getByTestId('goal-reached-card').props['style']) as {
      height: number;
    };
    expect(card.height).toBeCloseTo((PADDING + 150 + 189) * content.scale);
    expect(StyleSheet.flatten(screen.getByTestId('goal-reached').props['style'])).toMatchObject({
      justifyContent: 'center',
    });
  });

  it('uncovers the card under a slanted edge that straightens as it reaches the top (fgIn)', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: 4 });
    await layOut('goal-reached', 351, 487);
    const cut = () =>
      (
        getAnimatedStyle(screen.getByTestId('goal-reached-cut')) as {
          transform: [{ scaleY: number }];
        }
      ).transform[0].scaleY;
    await wait(100);
    expect(cut()).toBeGreaterThan(0);

    await wait(1000);
    expect(cut()).toBe(0);
  });

  it("draws no wedge of the page's colour over a photo, where it would show", async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <FeedGround photo={{ source: 7, brightest: 0.85 }}>
          <GoalReachedCard goal={3} words={['dawn']} streak={4} mascot={() => null} />
        </FeedGround>
      </EditionProvider>,
    );
    await layOut('goal-reached', 351, 487);
    expect(screen.getByTestId('goal-reached-enter')).toBeOnTheScreen();
    expect(screen.queryByTestId('goal-reached-cut')).toBeNull();
  });

  it('throws its shards over the card’s edges, outside the clipped card', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: 4 });
    expect(screen.getByTestId('goal-reached-shard-0')).toBeTruthy();
    expect(
      within(screen.getByTestId('goal-reached-enter')).queryByTestId('goal-reached-shard-0'),
    ).toBeNull();
  });

  it('throws shards out from its middle that fade away', async () => {
    await renderFeed({ goal: 3, words: ['dawn'], streak: 4 });
    expect(pose('goal-reached-shard-0').opacity).toBe(0);

    await wait(800);
    const flying = pose('goal-reached-shard-0');
    expect(flying.opacity).toBeGreaterThan(0);
    expect(flying.x).toBeLessThan(0);
    expect(flying.y).toBeLessThan(0);

    await wait(1200);
    expect(pose('goal-reached-shard-0').opacity).toBe(0);
  });

  it('only fades in under Reduce Motion, its parts in place and no shards', async () => {
    await renderFeed({ goal: 3, words: ['dawn', 'spark'], streak: 4 }, jest.fn(), true);
    const start = pose('goal-reached-enter');
    expect(start.opacity).toBeLessThan(1);
    expect(start.y).toBe(0);
    for (const part of ['title', 'word-1', 'mascot', 'button']) {
      expect(pose(`goal-reached-${part}`)).toEqual(AT_REST);
    }
    expect(screen.queryByTestId('goal-reached-shard-0')).toBeNull();

    await wait(300);
    expect(pose('goal-reached-enter')).toEqual(AT_REST);
  });
});
