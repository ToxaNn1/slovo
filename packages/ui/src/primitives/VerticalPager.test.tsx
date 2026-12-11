import type { Haptics } from '@slovo/core';
import {
  HapticsProvider,
  PagerScrollView,
  useFeedPage,
  VerticalPager,
  type VerticalPagerHandle,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Activity, createRef, type Ref } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';

const PAGES = ['First', 'Second', 'Third'];
/** The pager's height, in points. */
const HEIGHT = 800;
/** The names of the VoiceOver actions that turn the page. */
const TURN_LABELS = { next: 'Next page', previous: 'Previous page' };

/** Haptics that play nothing. */
const noHaptics: Haptics = {
  selection: () => undefined,
  impactLight: () => undefined,
  impactMedium: () => undefined,
  success: () => undefined,
  warning: () => undefined,
};

/** A page whose text offers the page-turn actions to VoiceOver. */
function TurnablePage({ page }: { page: string }) {
  return <Text {...useFeedPage().turnActions}>{page}</Text>;
}

async function renderPager({
  initialIndex = 0,
  onIndexChange = jest.fn(),
  onIndexSettled = jest.fn(),
  selection = jest.fn(),
  pages = PAGES,
  ref = null,
  onRender = () => undefined,
  pageKey,
  scrolling = false,
}: {
  /** Puts each page in a `PagerScrollView`, `${page}-scroll`, as a page taller than the screen does. */
  scrolling?: boolean;
  initialIndex?: number;
  /** The key of a page, by its item, as the Feed's; by index without one. */
  pageKey?: (page: string) => string;
  pages?: readonly string[];
  ref?: Ref<VerticalPagerHandle>;
  /** Hears of each page the pager renders. */
  onRender?: (page: string) => void;
  onIndexChange?: (index: number) => void;
  onIndexSettled?: (index: number) => void;
  /** The light tick of a selection, which a swipe plays as it turns the page. */
  selection?: () => void;
}) {
  const haptics: Haptics = {
    selection,
    impactLight: jest.fn(),
    impactMedium: jest.fn(),
    success: jest.fn(),
    warning: jest.fn(),
  };
  // Out of sight the pager waits in a hidden Activity, as the Feed's tab does.
  const pager = (items: readonly string[], hidden = false) => (
    <HapticsProvider haptics={haptics}>
      <Activity mode={hidden ? 'hidden' : 'visible'}>
        <VerticalPager
          testID="pager"
          items={items}
          {...(pageKey === undefined ? {} : { pageKey })}
          initialIndex={initialIndex}
          onIndexChange={onIndexChange}
          onIndexSettled={onIndexSettled}
          renderPage={(page) => {
            onRender(page);
            return scrolling ? (
              <PagerScrollView testID={`${page}-scroll`}>
                <TurnablePage page={page} />
              </PagerScrollView>
            ) : (
              <TurnablePage page={page} />
            );
          }}
          turnActionLabels={TURN_LABELS}
          ref={ref}
        />
      </Activity>
    </HapticsProvider>
  );
  await render(pager(pages));
  // The pages are drawn once the pager knows its height.
  await fireEvent(screen.getByTestId('pager'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 400, height: HEIGHT } },
  });
  /** Gives the pager other pages, as its owner does when pages leave, and hides it out of sight. */
  return async (items: readonly string[], { hidden = false } = {}) => {
    await screen.rerender(pager(items, hidden));
  };
}

/** The longest a page takes to settle, swiped or turned without a swipe. */
const SETTLE_MS = 300;

/** Where the page showing `text` stands: its offset in points and its opacity. */
function pageAt(text: string): { y: number; opacity: number } {
  let node = screen.getByText(text, { includeHiddenElements: true }).parent;
  while (node !== null && node.props['jestAnimatedStyle'] === undefined) node = node.parent;
  if (node === null) throw new Error(`No page holds «${text}».`);
  const style = getAnimatedStyle(node) as {
    opacity?: number;
    transform?: { translateY?: number }[];
  };
  const y = style.transform?.find((step) => step.translateY !== undefined)?.translateY ?? 0;
  return { y, opacity: style.opacity ?? 1 };
}

/** Where the page showing `text` stands every frame for that many milliseconds. */
async function pageOver(text: string, ms: number) {
  const frames: { y: number; opacity: number }[] = [];
  for (let time = 0; time < ms; time += 16) {
    await act(() => {
      jest.advanceTimersByTime(16);
    });
    frames.push(pageAt(text));
  }
  return frames;
}

/** How far, in points, a drag goes before the swipe takes it, as on the device. */
const ACTIVATION = 12;

/**
 * A vertical drag by `distance` points (up is negative), let go at `velocity`
 * points per second. The swipe takes it after `ACTIVATION` points, and the
 * first move it reports is from there.
 */
async function swipe(distance: number, velocity: number, { settle = true } = {}) {
  const start = Math.sign(distance) * ACTIVATION;
  await act(() => {
    fireGestureHandler(getByGestureTestId('pager-swipe'), [
      { state: State.BEGAN, translationY: 0, velocityY: 0 },
      // The swipe starts here, then reports its first move from the same point.
      { state: State.ACTIVE, translationY: start, velocityY: velocity },
      { state: State.ACTIVE, translationY: start, velocityY: velocity },
      { state: State.ACTIVE, translationY: distance, velocityY: velocity },
      { state: State.END, translationY: distance, velocityY: velocity },
    ]);
  });
  if (!settle) return;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SETTLE_MS);
  });
}

describe('VerticalPager', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('puts only the current page before the reader', async () => {
    await renderPager({});

    expect(screen.getByText('First')).toBeTruthy();
    expect(screen.queryByText('Second')).toBeNull();
  });

  it('draws its pages in the first frame at the height it expects, before it is laid out', async () => {
    await render(
      <HapticsProvider haptics={noHaptics}>
        <VerticalPager
          testID="pager"
          items={PAGES}
          expectedHeight={700}
          renderPage={(page) => <TurnablePage page={page} />}
        />
      </HapticsProvider>,
    );

    expect(screen.getByText('First')).toBeTruthy();
    expect(pageAt('Second').y).toBe(700);

    // The measured height takes over once the pager is laid out.
    await fireEvent(screen.getByTestId('pager'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: HEIGHT } },
    });
    await act(() => {
      jest.advanceTimersByTime(16);
    });
    expect(pageAt('Second').y).toBe(HEIGHT);
  });

  it('draws no page before it is laid out when it expects no height', async () => {
    await render(
      <HapticsProvider haptics={noHaptics}>
        <VerticalPager
          testID="pager"
          items={PAGES}
          renderPage={(page) => <TurnablePage page={page} />}
        />
      </HapticsProvider>,
    );

    expect(screen.queryByText('First')).toBeNull();
  });

  it('has the page after the next one ready before a swipe, so none mounts while it moves', async () => {
    await renderPager({});

    expect(screen.getByText('Third', { includeHiddenElements: true })).toBeTruthy();
  });

  it('tells a swipe’s turn as settled once the page comes to rest, not while it moves (27.11 pass)', async () => {
    const onIndexChange = jest.fn();
    const onIndexSettled = jest.fn();
    await renderPager({ onIndexChange, onIndexSettled });

    await swipe(-500, -200, { settle: false });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS / 3);
    });
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(onIndexSettled).not.toHaveBeenCalled();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    expect(onIndexSettled).toHaveBeenCalledTimes(1);
    expect(onIndexSettled).toHaveBeenCalledWith(1);
  });

  it('stays on the page a swipe heads for when its owner shows the page the swipe leaves', async () => {
    const ref = createRef<VerticalPagerHandle>();
    const onIndexSettled = jest.fn();
    await renderPager({ ref, onIndexSettled });

    await swipe(-500, -200, { settle: false });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS / 3);
    });
    // The owner still holds the page the swipe left, as the Feed does until
    // it hears of the turn, and shows it when its cards change.
    await act(() => {
      ref.current?.showPage(0);
    });
    expect(onIndexSettled).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });

    expect(pageAt('Second').y).toBe(0);
    expect(onIndexSettled).toHaveBeenCalledTimes(1);
    expect(onIndexSettled).toHaveBeenCalledWith(1);
  });

  it('shows the page of the last jump when two come before it re-renders', async () => {
    const ref = createRef<VerticalPagerHandle>();
    await renderPager({ ref });

    // The Feed's cards change and it shows the reader's card; its landing
    // then shows the card it landed on, before the pager draws the first.
    await act(() => {
      ref.current?.showPage(1);
      ref.current?.showPage(0);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });

    expect(pageAt('First').y).toBe(0);
  });

  it('mounts none of the pages between the page at rest and the one a jump shows', async () => {
    const ref = createRef<VerticalPagerHandle>();
    const pages = Array.from({ length: 30 }, (_, page) => `Page ${String(page)}`);
    const rendered = new Set<string>();
    await renderPager({ ref, pages, initialIndex: 25, onRender: (page) => rendered.add(page) });
    rendered.clear();

    await act(() => {
      ref.current?.showPage(2);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });

    expect(screen.getByText('Page 2')).toBeTruthy();
    for (const page of [5, 10, 15, 20]) expect(rendered.has(`Page ${String(page)}`)).toBe(false);
  });

  it('turns to the next page on a swipe up', async () => {
    const onIndexChange = jest.fn();
    const selection = jest.fn();
    await renderPager({ onIndexChange, selection });

    await swipe(-HEIGHT / 2, -100);

    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(selection).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
  });

  it('turns the page when a page that measured taller than the screen does not scroll (QA 10.12)', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ onIndexChange, scrolling: true });
    // The page's content measured taller than its view, but no scroll comes of the drag.
    const scroll = screen.getByTestId('First-scroll');
    await fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: HEIGHT } },
    });
    await fireEvent(scroll, 'contentSizeChange', 400, HEIGHT + 200);
    // The page's scroll reaches the swipe on the UI thread.
    await act(() => {
      jest.advanceTimersByTime(16);
    });

    // The finger moves frame by frame, as on the device.
    const moves = [-12, -12, -30, -60, -120, -240, -400];
    await act(() => {
      fireGestureHandler(getByGestureTestId('pager-swipe'), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        ...moves.map((translationY) => ({ state: State.ACTIVE, translationY, velocityY: -100 })),
        { state: State.END, translationY: -400, velocityY: -100 },
      ]);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('turns to the previous page on a swipe down', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ initialIndex: 1, onIndexChange });

    await swipe(HEIGHT / 2, 100);

    expect(onIndexChange).toHaveBeenCalledWith(0);
    expect(screen.getByText('First')).toBeTruthy();
  });

  it('turns on a short flick', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ onIndexChange });

    await swipe(-40, -1200);

    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('stays on the page after a short slow drag', async () => {
    const onIndexChange = jest.fn();
    const selection = jest.fn();
    await renderPager({ onIndexChange, selection });

    await swipe(-HEIGHT / 10, -100);

    expect(onIndexChange).not.toHaveBeenCalled();
    expect(selection).not.toHaveBeenCalled();
    expect(screen.getByText('First')).toBeTruthy();
  });

  it('turns one page however long and fast the swipe', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ onIndexChange });

    await swipe(-HEIGHT * 2, -3000);

    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('turns no further than the last page', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ initialIndex: 2, onIndexChange });

    await swipe(-HEIGHT / 2, -3000);

    expect(onIndexChange).not.toHaveBeenCalled();
    expect(screen.getByText('Third')).toBeTruthy();
  });

  it('turns to no page once every page has left', async () => {
    const onIndexChange = jest.fn();
    const pagesLeft = await renderPager({ onIndexChange });
    await pagesLeft([]);

    await swipe(-HEIGHT / 2, -3000);
    await swipe(HEIGHT / 2, 3000);

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('shows the last page left once the current page and those after it leave', async () => {
    const setPages = await renderPager({ initialIndex: 2 });

    await setPages(['First', 'Second']);

    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('stays on its page when it comes back in sight after it followed its page (09.12)', async () => {
    const setPages = await renderPager({
      pages: ['First', 'Second', 'Third', 'Fourth'],
      initialIndex: 2,
      pageKey: (page) => page,
    });
    // The pages before it leave: the pager follows «Third» to the first page.
    await setPages(['Third', 'Fourth']);
    await swipe(-HEIGHT / 2, -3000);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });

    await setPages(['Third', 'Fourth'], { hidden: true });
    await setPages(['Third', 'Fourth']);
    const frames = await pageOver('Fourth', 100);

    expect(frames.every(({ y }) => y === 0)).toBe(true);
  });

  it('turns the page with the VoiceOver actions of the current page', async () => {
    const onIndexChange = jest.fn();
    await renderPager({ onIndexChange });
    expect(screen.getByText('First').props['accessibilityActions']).toEqual([
      { name: 'next', label: TURN_LABELS.next },
    ]);

    await fireEvent(screen.getByText('First'), 'accessibilityAction', {
      nativeEvent: { actionName: 'next' },
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.getByText('Second').props['accessibilityActions']).toEqual([
      { name: 'next', label: TURN_LABELS.next },
      { name: 'previous', label: TURN_LABELS.previous },
    ]);
    // The page left behind offers none.
    expect(
      screen.getByText('First', { includeHiddenElements: true }).props['accessibilityActions'],
    ).toBeUndefined();
  });

  it('settles a swipe on a spring within 300 ms, never past the page', async () => {
    await renderPager({});

    await swipe(-HEIGHT / 2, -1500, { settle: false });
    const frames = await pageOver('Second', SETTLE_MS);

    // Let go half way, the page moves on from there and stops on its place.
    expect(frames[0]?.y).toBeGreaterThan(0);
    expect(frames[0]?.y).toBeLessThan(HEIGHT / 2);
    expect(frames.every(({ y }) => y >= 0)).toBe(true);
    expect(frames.at(-1)?.y).toBe(0);
    expect(pageAt('First').y).toBe(-HEIGHT);
  });

  it('turns without a swipe in 300 ms', async () => {
    await renderPager({});

    await fireEvent(screen.getByText('First'), 'accessibilityAction', {
      nativeEvent: { actionName: 'next' },
    });
    const frames = await pageOver('Second', SETTLE_MS);

    expect(frames[0]?.y).toBeGreaterThan(0);
    expect(frames.at(-1)?.y).toBe(0);
  });

  it('cross-fades the pages in place under Reduce Motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onIndexChange = jest.fn();
    await renderPager({ onIndexChange });

    await swipe(-HEIGHT / 2, -100, { settle: false });
    const frames = await pageOver('Second', SETTLE_MS);

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(frames.every(({ y }) => y === 0)).toBe(true);
    expect(frames.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
    expect(frames.at(-1)?.opacity).toBe(1);
    expect(pageAt('First')).toEqual({ y: 0, opacity: 0 });
  });
});
