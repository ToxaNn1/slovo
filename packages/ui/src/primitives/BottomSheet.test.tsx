import {
  BottomSheet,
  EditionProvider,
  RouteProvider,
  SheetScrollView,
  useSheetOnScreen,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Activity, useState } from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  Text,
  type KeyboardEvent,
} from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { watchModals } from '../test-modal';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function sheet(visible: boolean, onClose: () => void, onDismissed: () => void) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <BottomSheet visible={visible} onClose={onClose} onDismissed={onDismissed} testID="sheet">
          <Text>Content</Text>
        </BottomSheet>
      </EditionProvider>
    </SafeAreaProvider>
  );
}

/**
 * The sheet's owner: `visible` from the test, and, when it `closesOnAsk`, closed
 * at once by its own `onClose`, as an owner that agrees to close.
 */
function Owner({
  visible,
  closesOnAsk,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  closesOnAsk: boolean;
  onClose: () => void;
  onDismissed: () => void;
}) {
  const [closed, setClosed] = useState(false);
  return sheet(
    visible && !closed,
    () => {
      onClose();
      if (closesOnAsk) setClosed(true);
    },
    onDismissed,
  );
}

async function renderSheet({ closesOnAsk = false }: { closesOnAsk?: boolean } = {}) {
  const onClose = jest.fn();
  const onDismissed = jest.fn();
  const owner = (visible: boolean) => (
    <Owner
      visible={visible}
      closesOnAsk={closesOnAsk}
      onClose={onClose}
      onDismissed={onDismissed}
    />
  );
  await render(owner(true));
  await layOut();
  const close = async () => {
    await screen.rerender(owner(false));
  };
  const open = async () => {
    await screen.rerender(owner(true));
    await layOut();
  };
  return { onClose, onDismissed, close, open };
}

/** Lays out the sheet's panel, as the native side does once it is on screen; Jest measures nothing. */
async function layOut({ y = 0, height = 400 }: { y?: number; height?: number } = {}) {
  await fireEvent(screen.getByTestId('sheet-panel'), 'layout', {
    nativeEvent: { layout: { x: 0, y, width: 390, height } },
  });
}

/** Where the sheet is: how far down from its place, and how opaque. */
function sheetNow(): { down: number; opacity: number } {
  const style = getAnimatedStyle(screen.getByTestId('sheet-panel')) as {
    transform?: { translateY: number }[];
    opacity?: number;
  };
  return { down: style.transform?.[0]?.translateY ?? 0, opacity: style.opacity ?? 1 };
}

/** Lets the given milliseconds pass on the faked timers. */
async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** A drag on its top by `distance` points down, let go at `velocity` points per second. */
async function drag(distance: number, velocity: number) {
  await act(() => {
    fireGestureHandler(getByGestureTestId('sheet-drag'), [
      { state: State.BEGAN, translationY: 0, velocityY: 0 },
      { state: State.ACTIVE, translationY: 0, velocityY: velocity },
      { state: State.ACTIVE, translationY: distance, velocityY: velocity },
      { state: State.END, translationY: distance, velocityY: velocity },
    ]);
  });
  // What the gesture hands to the JavaScript thread arrives on the next tick.
  await pass(0);
}

function reduceMotion(on: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);
}

/** Says the sheet's Modal is off the screen, as iOS does once it has dismissed it. */
let modalGone: () => Promise<void>;

describe('BottomSheet', () => {
  beforeEach(() => {
    modalGone = watchModals().gone;
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('slides up in 450 ms, a little past its place first', async () => {
    await renderSheet();
    await pass(150);

    expect(sheetNow().down).toBeGreaterThan(0);
    expect(sheetNow().opacity).toBe(1);

    await pass(180);

    expect(sheetNow().down).toBeLessThan(0);

    await pass(120);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('waits below until its panel is laid out, then slides up', async () => {
    await render(sheet(true, jest.fn(), jest.fn()));
    await pass(450);

    expect(sheetNow().down).toBeGreaterThan(0);

    await layOut();
    await pass(450);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('is gone when closed before its panel is laid out, though the layout lands after', async () => {
    const onDismissed = jest.fn();
    await render(sheet(true, jest.fn(), onDismissed));
    await screen.rerender(sheet(false, jest.fn(), onDismissed));
    await layOut();
    await pass(450);

    expect(screen.queryByText('Content')).toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();

    await modalGone();

    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it('fades in place, with Reduce Motion', async () => {
    reduceMotion(true);
    await renderSheet();
    await pass(150);

    expect(sheetNow().down).toBe(0);
    expect(sheetNow().opacity).toBeGreaterThan(0);
    expect(sheetNow().opacity).toBeLessThan(1);

    await pass(150);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('fades out in place when closed, with Reduce Motion', async () => {
    reduceMotion(true);
    const { onDismissed, close } = await renderSheet();
    await pass(300);
    await close();
    await pass(110);

    expect(sheetNow().down).toBe(0);
    expect(sheetNow().opacity).toBeGreaterThan(0);
    expect(sheetNow().opacity).toBeLessThan(1);

    await pass(200);

    expect(screen.queryByText('Content')).toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();

    await modalGone();

    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it('springs back within 300 ms after a short drag', async () => {
    const { onClose } = await renderSheet();
    await pass(300);
    await drag(60, 0);
    await pass(50);

    expect(sheetNow().down).toBeGreaterThan(0);

    await pass(300);

    expect(sheetNow().down).toBeCloseTo(0, 0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is back in place at once after a short drag, with Reduce Motion', async () => {
    reduceMotion(true);
    await renderSheet();
    await pass(300);
    await drag(60, 0);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('carries on down from where a flick leaves it, then is gone', async () => {
    const { onClose, onDismissed } = await renderSheet({ closesOnAsk: true });
    await pass(300);
    await drag(40, 1500);

    expect(onClose).toHaveBeenCalledTimes(1);

    await pass(50);

    expect(sheetNow().down).toBeGreaterThan(40);
    expect(sheetNow().opacity).toBe(1);

    await pass(400);

    expect(screen.queryByText('Content')).toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();

    await modalGone();

    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it('springs back in place when its owner keeps it open after a flick', async () => {
    const { onClose } = await renderSheet();
    await pass(300);
    await drag(40, 1500);

    expect(onClose).toHaveBeenCalledTimes(1);

    await pass(400);

    expect(sheetNow().down).toBeCloseTo(0, 0);
    expect(screen.getByText('Content')).toBeOnTheScreen();
  });

  it('is back in place at once when its owner keeps it open after a flick, with Reduce Motion', async () => {
    reduceMotion(true);
    await renderSheet();
    await pass(300);
    await drag(40, 1500);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('slides up again in 450 ms when opened after a flick closed it', async () => {
    const { close, open } = await renderSheet();
    await pass(300);
    await drag(40, 1500);
    await close();
    await pass(500);

    await open();
    await pass(150);

    expect(sheetNow().down).toBeGreaterThan(0);

    await pass(300);

    expect(sheetNow()).toEqual({ down: 0, opacity: 1 });
  });

  it('fades out where a flick leaves it, with Reduce Motion', async () => {
    reduceMotion(true);
    const { onDismissed } = await renderSheet({ closesOnAsk: true });
    await pass(300);
    await drag(40, 1500);
    await pass(110);

    expect(sheetNow().down).toBe(40);
    expect(sheetNow().opacity).toBeLessThan(1);

    await pass(200);

    expect(screen.queryByText('Content')).toBeNull();
    expect(onDismissed).not.toHaveBeenCalled();

    await modalGone();

    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it('asks to close at a tap on the scrim', async () => {
    const { onClose } = await renderSheet();
    await pass(450);

    await fireEvent.press(screen.getByTestId('sheet-scrim'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks to close at a tap on its slanted top, where a tall sheet leaves the scrim', async () => {
    const { onClose } = await renderSheet();
    await pass(450);

    await act(() => {
      fireGestureHandler(getByGestureTestId('sheet-tap'), [
        { state: State.BEGAN },
        { state: State.ACTIVE },
        { state: State.END },
      ]);
    });
    await pass(0);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('BottomSheet over a keyboard', () => {
  const SCREEN = Dimensions.get('window').height;
  const PANEL = 400;
  const KEYBOARD = 216;
  let keyboard: Map<string, (event: KeyboardEvent) => void>;

  beforeEach(() => {
    modalGone = watchModals().gone;
    jest.useFakeTimers();
    reduceMotion(false);
    keyboard = new Map();
    const real = Keyboard.addListener.bind(Keyboard);
    jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener, context) => {
      keyboard.set(name, listener);
      return real(name, listener, context);
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** iOS says the keyboard starts to move, up over the screen or down off it. */
  async function keyboardMoves(name: 'keyboardWillShow' | 'keyboardWillHide') {
    const screenY = name === 'keyboardWillShow' ? SCREEN - KEYBOARD : SCREEN;
    const place = { screenX: 0, screenY, width: 390, height: KEYBOARD };
    await act(() => {
      keyboard.get(name)?.({
        duration: 250,
        easing: 'keyboard',
        startCoordinates: place,
        endCoordinates: place,
        isEventFromThisApp: true,
      });
    });
  }

  /** Where the sheet's top edge is drawn, from the screen's top. */
  function topNow(): number {
    const room = getAnimatedStyle(screen.getByTestId('sheet-room')) as { paddingBottom: number };
    return SCREEN - room.paddingBottom - PANEL + sheetNow().down;
  }

  /** How much of the screen's bottom the sheet's fill covers. */
  function filled(): number {
    return (getAnimatedStyle(screen.getByTestId('sheet-under')) as { height: number }).height;
  }

  /** The top edge every 20 ms, from now on. */
  async function topsOver(ms: number): Promise<number[]> {
    const tops = [topNow()];
    for (let passed = 0; passed < ms; passed += 20) {
      await pass(20);
      tops.push(topNow());
    }
    return tops;
  }

  const steps = (tops: number[]) => tops.slice(1).map((top, index) => top - (tops[index] ?? top));

  /** An open sheet at rest over the keyboard. */
  async function renderOverKeyboard() {
    const owner = await renderSheet();
    await pass(450);
    await keyboardMoves('keyboardWillShow');
    await pass(450);
    expect(topNow()).toBe(SCREEN - KEYBOARD - PANEL);
    return owner;
  }

  it('rises with a keyboard that shows', async () => {
    await renderSheet();
    await pass(450);

    await keyboardMoves('keyboardWillShow');
    const tops = await topsOver(300);

    expect(tops[0]).toBe(SCREEN - PANEL);
    expect(tops.at(-1)).toBe(SCREEN - KEYBOARD - PANEL);
    expect(Math.min(...steps(tops))).toBeGreaterThan(-80);
  });

  it('comes down with a keyboard that hides under an open sheet', async () => {
    await renderOverKeyboard();

    await keyboardMoves('keyboardWillHide');
    const tops = await topsOver(300);

    expect(tops.at(-1)).toBe(SCREEN - PANEL);
    expect(Math.max(...steps(tops))).toBeLessThan(80);
  });

  it('is filled down to the bottom of the screen while the keyboard is up or leaving', async () => {
    await renderOverKeyboard();
    const gap = () => SCREEN - (topNow() + PANEL);
    expect(filled()).toBeGreaterThanOrEqual(KEYBOARD);

    await keyboardMoves('keyboardWillHide');
    await pass(60);

    expect(gap()).toBeGreaterThan(0);
    expect(filled()).toBeGreaterThanOrEqual(gap());

    await pass(300);
    expect(filled()).toBe(0);
  });

  it('slides away from over the keyboard without a jump, whole off the screen', async () => {
    const { close } = await renderOverKeyboard();

    await close();
    await keyboardMoves('keyboardWillHide');
    const tops = await topsOver(200);

    expect(Math.min(...steps(tops))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps(tops))).toBeLessThan(100);
    expect(tops.at(-1)).toBeGreaterThan(SCREEN - 80);
  });

  it('fades out where it is over the keyboard, with Reduce Motion', async () => {
    reduceMotion(true);
    const { close } = await renderOverKeyboard();

    await close();
    await keyboardMoves('keyboardWillHide');
    await pass(60);

    expect(topNow()).toBe(SCREEN - KEYBOARD - PANEL);
    expect(sheetNow().opacity).toBeLessThan(1);
    // Exactly to the sheet's edge: an overlap of two faded fills shows as a line.
    expect(filled()).toBe(KEYBOARD);
  });

  it('comes back at the bottom when opened again as it fades, its keyboard gone, with Reduce Motion', async () => {
    reduceMotion(true);
    const { close, open } = await renderOverKeyboard();
    await close();
    await keyboardMoves('keyboardWillHide');
    await pass(60);

    await open();
    await pass(450);

    expect(sheetNow().opacity).toBe(1);
    expect(topNow()).toBe(SCREEN - PANEL);
  });

  it('keeps its top still when the keyboard squeezes a tall sheet', async () => {
    await renderSheet();
    await pass(450);

    await layOut({ height: PANEL - 100 });
    await pass(20);

    expect(sheetNow().down).toBe(0);
  });

  it('goes on without a jump when the keyboard lifts it to the top and squeezes it in one layout', async () => {
    await renderSheet();
    await pass(450);
    await layOut({ y: 60 });
    await pass(20);

    await layOut({ y: 40, height: PANEL - 50 });
    await pass(20);

    expect(sheetNow().down).toBe(0);
  });

  it('eases to a new height when its content changes', async () => {
    await renderSheet();
    await pass(450);

    await layOut({ y: 100, height: PANEL - 100 });
    await pass(20);

    expect(sheetNow().down).toBeLessThan(-40);

    await pass(300);
    expect(sheetNow().down).toBe(0);
  });

  describe('on Android', () => {
    /** The system bars, which the sheet's own window lies under and the app's height leaves out. */
    const BARS = 72;
    const WINDOW = SCREEN + BARS;

    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });

    /** Android says the keyboard has moved once it is in its place; it names no duration. */
    async function keyboardMoved(name: 'keyboardDidShow' | 'keyboardDidHide') {
      const screenY = name === 'keyboardDidShow' ? WINDOW - KEYBOARD : WINDOW;
      const place = { screenX: 0, screenY, width: 390, height: KEYBOARD };
      await act(() => {
        keyboard.get(name)?.({ duration: 0, easing: 'keyboard', endCoordinates: place });
      });
      await pass(450);
    }

    async function renderInWindow() {
      await renderSheet();
      await fireEvent(screen.getByTestId('sheet'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: WINDOW } },
      });
      await pass(450);
    }

    /** How far the sheet's bottom edge stands above the bottom of its window. */
    function roomNow(): number {
      const room = getAnimatedStyle(screen.getByTestId('sheet-room')) as { paddingBottom: number };
      return room.paddingBottom;
    }

    it('stands on the keyboard once it is up, measured from the bottom of its own window', async () => {
      await renderInWindow();
      expect(roomNow()).toBe(0);

      await keyboardMoved('keyboardDidShow');

      expect(roomNow()).toBe(KEYBOARD);
      expect(sheetNow().down).toBe(0);
      expect(filled()).toBeGreaterThanOrEqual(KEYBOARD);
    });

    it('comes back to the bottom once the keyboard is gone', async () => {
      await renderInWindow();
      await keyboardMoved('keyboardDidShow');
      expect(roomNow()).toBe(KEYBOARD);

      await keyboardMoved('keyboardDidHide');

      expect(roomNow()).toBe(0);
      expect(filled()).toBe(0);
    });
  });
});

describe('BottomSheet on a route', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function onRoute(route: string, onClose?: () => void) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <RouteProvider route={route}>
            {/* Without `onClose`, as the Game's answer sheet, which only «Далі» closes. */}
            {onClose === undefined ? (
              <BottomSheet visible testID="sheet">
                <Text>Content</Text>
              </BottomSheet>
            ) : (
              <BottomSheet visible onClose={onClose} testID="sheet">
                <Text>Content</Text>
              </BottomSheet>
            )}
          </RouteProvider>
        </EditionProvider>
      </SafeAreaProvider>
    );
  }

  it('asks to close when another route comes on screen', async () => {
    const onClose = jest.fn();
    await render(onRoute('/settings/notifications', onClose));
    await pass(450);
    expect(onClose).not.toHaveBeenCalled();

    await screen.rerender(onRoute('/settings/about', onClose));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves while another route is on screen when only its content closes it, and is back with its route', async () => {
    await render(onRoute('/game/w_1'));
    await pass(450);
    expect(screen.getByText('Content')).toBeOnTheScreen();

    await screen.rerender(onRoute('/settings/about'));
    await pass(300);
    expect(screen.queryByText('Content')).not.toBeOnTheScreen();

    await screen.rerender(onRoute('/game/w_1'));
    await pass(450);
    expect(screen.getByText('Content')).toBeOnTheScreen();
  });
});

// Owner checks 30.11: a pull down on a sheet's body closes it, as on its top.
describe('SheetScrollView', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function renderScrolling() {
    const onClose = jest.fn();
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <BottomSheet visible onClose={onClose} testID="sheet">
            <SheetScrollView testID="sheet-scroll">
              <Text>Content</Text>
            </SheetScrollView>
          </BottomSheet>
        </EditionProvider>
      </SafeAreaProvider>,
    );
    await layOut();
    await pass(450);
    return { onClose };
  }

  /** A pull on the sheet's body by `distance` points down, let go at `velocity` points per second. */
  async function pull(distance: number, velocity: number) {
    await act(() => {
      fireGestureHandler(getByGestureTestId('sheet-scroll-pull'), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 0, velocityY: velocity },
        { state: State.ACTIVE, translationY: distance, velocityY: velocity },
        { state: State.END, translationY: distance, velocityY: velocity },
      ]);
    });
    await pass(0);
  }

  it('closes the sheet on a pull down while its content is at the top', async () => {
    const { onClose } = await renderScrolling();

    await pull(200, 300);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('springs the sheet back on a short, slow pull', async () => {
    const { onClose } = await renderScrolling();

    await pull(20, 50);
    await pass(400);

    expect(onClose).not.toHaveBeenCalled();
    expect(sheetNow().down).toBeCloseTo(0, 1);
  });

  it('scrolls its content back up, never closing the sheet, while the content is scrolled down', async () => {
    const { onClose } = await renderScrolling();
    await fireEvent.scroll(screen.getByTestId('sheet-scroll'), {
      nativeEvent: {
        contentOffset: { x: 0, y: 120 },
        contentSize: { width: 390, height: 900 },
        layoutMeasurement: { width: 390, height: 400 },
      },
    });

    await pull(200, 300);

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('BottomSheet as it closes', () => {
  beforeEach(() => {
    modalGone = watchModals().gone;
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /**
   * An owner whose sheet shows the `target` it opened for, as a sheet that
   * deletes a Collection does: closing clears the target, and an action
   * closes it.
   */
  function TargetOwner({ onAction }: { onAction: (target: string) => void }) {
    const [target, setTarget] = useState<string | null>(null);
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setTarget('Birds');
            }}
          >
            <Text>Open Birds</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setTarget('Trees');
            }}
          >
            <Text>Open Trees</Text>
          </Pressable>
          <BottomSheet
            visible={target !== null}
            onClose={() => {
              setTarget(null);
            }}
            testID="sheet"
          >
            <Text>{`Delete «${target ?? ''}»?`}</Text>
            {target !== null && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onAction(target);
                  setTarget(null);
                }}
              >
                <Text>Delete</Text>
              </Pressable>
            )}
          </BottomSheet>
        </EditionProvider>
      </SafeAreaProvider>
    );
  }

  async function renderTarget() {
    const onAction = jest.fn();
    await render(<TargetOwner onAction={onAction} />);
    await fireEvent.press(screen.getByText('Open Birds'));
    await layOut();
    await pass(450);
    return { onAction };
  }

  it('keeps the content it showed until it has slid away', async () => {
    const { onAction } = await renderTarget();

    await fireEvent.press(screen.getByText('Delete'));
    await pass(100);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Delete «Birds»?')).toBeTruthy();
    expect(screen.getByText('Delete')).toBeTruthy();
    expect(screen.queryByText('Delete «»?')).toBeNull();

    await pass(200);
    await modalGone();

    expect(screen.queryByText('Delete «Birds»?')).toBeNull();
  });

  it('takes no taps while it slides away, so an action runs once', async () => {
    const { onAction } = await renderTarget();

    await fireEvent.press(screen.getByText('Delete'));
    await pass(50);
    await fireEvent.press(screen.getByText('Delete'));
    await fireEvent.press(screen.getByTestId('sheet-scrim'));

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('shows fresh content at once when opened again while it slides away', async () => {
    await renderTarget();

    await fireEvent.press(screen.getByText('Delete'));
    await pass(100);
    await fireEvent.press(screen.getByText('Open Trees'));

    expect(screen.getByText('Delete «Trees»?')).toBeTruthy();
    expect(screen.queryByText('Delete «Birds»?')).toBeNull();
  });

  it('takes taps again once opened anew', async () => {
    const { onAction } = await renderTarget();

    await fireEvent.press(screen.getByText('Delete'));
    await pass(100);
    await fireEvent.press(screen.getByText('Open Trees'));
    await pass(450);
    await fireEvent.press(screen.getByText('Delete'));

    expect(onAction.mock.calls).toEqual([['Birds'], ['Trees']]);
  });
});

describe('useSheetOnScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  /** Says whether a sheet is on the screen, from outside it, as the celebrations ask. */
  function Asker() {
    return <Text testID="asked">{useSheetOnScreen() ? 'sheet' : 'none'}</Text>;
  }

  /** The sheet on a tab, `hidden` once another tab is on screen, and what asks beside it. */
  const screenWith = (visible: boolean, { hidden = false } = {}) => (
    <>
      <Activity mode={hidden ? 'hidden' : 'visible'}>
        {sheet(visible, jest.fn(), jest.fn())}
      </Activity>
      <Asker />
    </>
  );

  const asked = () => screen.getByTestId('asked', { includeHiddenElements: true });

  async function pass(ms: number) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  it('counts the sheet until iOS says its Modal is gone', async () => {
    const modals = watchModals();
    const { rerender } = await render(screenWith(false));
    expect(asked()).toHaveTextContent('none');

    await rerender(screenWith(true));
    expect(asked()).toHaveTextContent('sheet');
    // An open sheet counts for as long as it is open.
    await pass(10_000);
    expect(asked()).toHaveTextContent('sheet');

    await rerender(screenWith(false));
    await pass(400);
    expect(asked()).toHaveTextContent('sheet');
    await modals.gone();
    expect(asked()).toHaveTextContent('none');
  });

  it('stops counting a closed sheet iOS never says is gone', async () => {
    const { rerender } = await render(screenWith(true));
    await rerender(screenWith(false));
    await pass(1000);
    expect(asked()).toHaveTextContent('sheet');
    await pass(1000);
    expect(asked()).toHaveTextContent('none');
  });

  it('counts no sheet of a hidden tab, nor for long once the tab is back', async () => {
    const { rerender } = await render(screenWith(true));
    expect(asked()).toHaveTextContent('sheet');
    await rerender(screenWith(false, { hidden: true }));
    expect(asked()).toHaveTextContent('none');
    await pass(1000);
    await rerender(screenWith(false));
    await pass(2000);
    expect(asked()).toHaveTextContent('none');
  });
});
