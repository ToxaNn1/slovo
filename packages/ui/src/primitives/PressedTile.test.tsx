import { Button, EditionProvider, IconButton, PressedTile } from '@slovo/ui';
import { busySpinnerDelay } from '@slovo/ui/tokens';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';

function Edition({ children }: { children: ReactNode }) {
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      {children}
    </EditionProvider>
  );
}

type Draw = (onPress: () => void, disabled?: boolean) => ReactNode;

const pressables: [string, Draw][] = [
  [
    'PressedTile',
    (onPress: () => void, disabled = false) => (
      <PressedTile testID="it" accessibilityLabel="Go" onPress={onPress} disabled={disabled}>
        <Text>Go</Text>
      </PressedTile>
    ),
  ],
  ...(['primary', 'neutral', 'onAccent', 'ghost'] as const).map(
    (variant) =>
      [
        `Button ${variant}`,
        (onPress: () => void, disabled = false) => (
          <Button testID="it" variant={variant} label="Go" onPress={onPress} disabled={disabled} />
        ),
      ] satisfies [string, Draw],
  ),
];

/** Where the face of the tile is, after the press has run its course. */
async function face() {
  await act(() => {
    jest.advanceTimersByTime(1000);
  });
  const style = getAnimatedStyle(screen.getByTestId('it-face')) as {
    opacity: number;
    transform: { translateY: number }[];
  };
  return { opacity: style.opacity, sunk: style.transform[0]?.translateY ?? 0 };
}

async function renderWith(reduceMotion: boolean, node: ReactNode) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduceMotion);
  await render(<Edition>{node}</Edition>);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe.each(pressables)('%s', (name, draw) => {
  const sinks = !name.includes('ghost');

  it('rests with its face up and acts on a press', async () => {
    const onPress = jest.fn();
    await renderWith(false, draw(onPress));

    expect(await face()).toEqual({ opacity: 1, sunk: 0 });
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it(sinks ? 'sinks onto its edge while pressed' : 'fades while pressed', async () => {
    await renderWith(false, draw(jest.fn()));

    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressIn');

    expect(await face()).toEqual(sinks ? { opacity: 1, sunk: 4 } : { opacity: 0.7, sunk: 0 });
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressOut');
    expect(await face()).toEqual({ opacity: 1, sunk: 0 });
  });

  it('fades in place of sinking under Reduce Motion', async () => {
    await renderWith(true, draw(jest.fn()));

    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'pressIn');

    expect(await face()).toEqual({ opacity: 0.7, sunk: 0 });
  });

  it('takes no press while it is disabled', async () => {
    const onPress = jest.fn();
    await renderWith(false, draw(onPress, true));

    const button = screen.getByRole('button', { name: 'Go' });
    await fireEvent.press(button);

    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
  });
});

describe('PressedTile with a long press', () => {
  it('takes a long press while disabled, and still no tap', async () => {
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    await renderWith(
      false,
      <PressedTile accessibilityLabel="Go" disabled onPress={onPress} onLongPress={onLongPress}>
        <Text>Go</Text>
      </PressedTile>,
    );

    const tile = screen.getByRole('button', { name: 'Go' });
    // Through the touch responder, as a finger: a disabled tile's tap reaches no handler.
    const user = userEvent.setup({
      advanceTimers: (ms) => {
        jest.advanceTimersByTime(ms);
      },
    });
    await user.press(tile);
    await user.longPress(tile);

    expect(onPress).not.toHaveBeenCalled();
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(tile).toBeDisabled();
  });
});

describe('Button', () => {
  it('shows that it is busy and takes no press until its request is answered', async () => {
    const onPress = jest.fn();
    await renderWith(false, <Button label="Send the code" onPress={onPress} busy />);

    const button = screen.getByRole('button', { name: 'Send the code' });
    await fireEvent.press(button);

    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeBusy();
  });

  it('shows a spinner only once the wait is long enough to notice, and none after it', async () => {
    const button = (busy: boolean) => (
      <Button label="Send the code" onPress={jest.fn()} busy={busy} testID="send" />
    );
    const wait = (ms: number) =>
      act(() => {
        jest.advanceTimersByTime(ms);
      });
    await renderWith(false, button(true));
    await wait(busySpinnerDelay - 1);
    expect(screen.queryByTestId('send-spinner')).toBeNull();
    await wait(1);
    expect(screen.getByTestId('send-spinner')).toBeOnTheScreen();

    await screen.rerender(<Edition>{button(false)}</Edition>);
    expect(screen.queryByTestId('send-spinner')).toBeNull();
  });

  it('says which of a choice is chosen', async () => {
    await renderWith(false, <Button label="Known" onPress={jest.fn()} selected />);

    expect(screen.getByRole('button', { name: 'Known' })).toBeSelected();
  });
});

describe('IconButton', () => {
  it('acts on a press under its label and takes none while disabled', async () => {
    const onPress = jest.fn();
    await renderWith(false, <IconButton icon="back" accessibilityLabel="Back" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await renderWith(
      false,
      <IconButton icon="close" accessibilityLabel="Close" onPress={onPress} disabled />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('PressedTile inert', () => {
  it('takes no press and does not sink, but is not read as dimmed', async () => {
    const onPress = jest.fn();
    await renderWith(
      false,
      <PressedTile testID="it" accessibilityLabel="Answer" onPress={onPress} inert>
        <Text>Answer</Text>
      </PressedTile>,
    );

    const tile = screen.getByRole('button', { name: 'Answer' });
    await userEvent.setup().press(tile);

    expect(onPress).not.toHaveBeenCalled();
    expect(await face()).toEqual({ opacity: 1, sunk: 0 });
    expect(tile).toBeEnabled();
  });
});

describe("a tile's edge", () => {
  it('stays a view of its own while it is clear, so Android keeps its corners', async () => {
    await renderWith(
      false,
      <PressedTile testID="it" tone="none" accessibilityLabel="Go" onPress={jest.fn()}>
        <Text>Go</Text>
      </PressedTile>,
    );
    const edge = screen.getByTestId('it').children[0];
    expect(edge).toHaveProp('collapsable', false);
    expect(edge).toHaveStyle({ position: 'absolute', backgroundColor: 'transparent' });
  });
});
