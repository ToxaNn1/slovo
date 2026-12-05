import type { Haptics } from '@slovo/core';
import { HapticsProvider, VerticalPager } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { FeedPage, FeedPageActions, useFeedPage } from './FeedPage';

/** The pager's height, in points. */
const HEIGHT = 800;
/** The longest a page takes to settle. */
const SETTLE_MS = 300;
const TURN_LABELS = { next: 'Next page', previous: 'Previous page' };

/** Each page's `turnBackHere`, by its name. */
const turnBack = new Map<string, (() => void) | undefined>();

/** A page that says where it stands in its life. */
function PhaseOf({ name }: { name: string }) {
  const page = useFeedPage();
  turnBack.set(name, page.turnBackHere);
  return (
    <Text {...page.turnActions}>
      {`${name}: ${page.phase}, ${page.came}${page.inPager ? '' : ', alone'}`}
    </Text>
  );
}

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function renderPager(items: readonly string[]) {
  const pager = (pages: readonly string[]) => (
    <HapticsProvider haptics={haptics}>
      <VerticalPager
        testID="pager"
        onIndexChange={jest.fn()}
        items={pages}
        renderPage={(page) => <PhaseOf name={page} />}
        turnActionLabels={TURN_LABELS}
      />
    </HapticsProvider>
  );
  await render(pager(items));
  await fireEvent(screen.getByTestId('pager'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 400, height: HEIGHT } },
  });
  return async (pages: readonly string[]) => {
    await screen.rerender(pager(pages));
  };
}

/** A swipe up to the next page, let go fast; the screen rests only with `settle`. */
async function swipeOn({ settle }: { settle: boolean }) {
  await act(() => {
    fireGestureHandler(getByGestureTestId('pager-swipe'), [
      { state: State.BEGAN, translationY: 0, velocityY: 0 },
      { state: State.ACTIVE, translationY: -12, velocityY: -200 },
      { state: State.ACTIVE, translationY: -12, velocityY: -200 },
      { state: State.ACTIVE, translationY: -500, velocityY: -200 },
      { state: State.END, translationY: -500, velocityY: -200 },
    ]);
  });
  // The turn reaches the JS thread a moment after the swipe lets go.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SETTLE_MS / 3);
  });
  if (!settle) return;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SETTLE_MS);
  });
}

const all = { includeHiddenElements: true };

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('A Feed page', () => {
  it('is current and alone outside a pager, as on the Entry screen', async () => {
    await render(<PhaseOf name="Card" />);
    expect(screen.getByText('Card: current, turn, alone')).toBeOnTheScreen();
  });

  it('takes the phase it is given', async () => {
    await render(
      <FeedPage page={{ phase: 'waiting', came: 'inPlace' }}>
        <PhaseOf name="Card" />
      </FeedPage>,
    );
    expect(screen.getByText('Card: waiting, inPlace, alone')).toBeOnTheScreen();
  });

  it('is current on the page the pager stands on, and waiting on its neighbours', async () => {
    await renderPager(['First', 'Second']);
    expect(screen.getByText('First: current, turn')).toBeOnTheScreen();
    expect(screen.getByText('Second: waiting, turn', all)).toBeTruthy();
  });

  it('is leaving while a turn takes it away, and waiting once the screen rests', async () => {
    await renderPager(['First', 'Second', 'Third']);
    await swipeOn({ settle: false });
    expect(screen.getByText('First: leaving, turn', all)).toBeTruthy();
    expect(screen.getByText('Second: current, turn')).toBeOnTheScreen();
    expect(screen.getByText('Third: waiting, turn', all)).toBeTruthy();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    expect(screen.getByText('First: waiting, turn', all)).toBeTruthy();
  });

  it('came in place when its content took the place of the one on screen with no turn', async () => {
    const showPages = await renderPager(['First', 'Second']);
    await showPages(['Other', 'Second']);
    expect(screen.getByText('Other: current, inPlace')).toBeOnTheScreen();
  });

  it('turns the pager back to itself from another page', async () => {
    await renderPager(['First', 'Second']);
    await swipeOn({ settle: true });
    expect(screen.getByText('First: waiting, turn', all)).toBeTruthy();
    await act(() => {
      turnBack.get('First')?.();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    expect(screen.getByText('First: current, turn')).toBeOnTheScreen();
  });

  it("puts a card's own VoiceOver actions ahead of the page turns", async () => {
    const onAction = jest.fn();
    await renderPager(['First', 'Second']);
    await screen.rerender(
      <HapticsProvider haptics={haptics}>
        <VerticalPager
          testID="pager"
          onIndexChange={jest.fn()}
          items={['First', 'Second']}
          renderPage={(page) => (
            <FeedPageActions actions={[{ name: 'known', label: 'Known' }]} onAction={onAction}>
              <PhaseOf name={page} />
            </FeedPageActions>
          )}
          turnActionLabels={TURN_LABELS}
        />
      </HapticsProvider>,
    );
    const card = screen.getByText('First: current, turn');
    expect(card.props['accessibilityActions']).toEqual([
      { name: 'known', label: 'Known' },
      { name: 'next', label: 'Next page' },
    ]);
    await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'known' } });
    expect(onAction).toHaveBeenCalledWith('known');
  });
});
