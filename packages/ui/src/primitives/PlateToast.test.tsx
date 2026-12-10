import type { Schedule } from '@slovo/core';
import { EditionProvider, UndoToastProvider, useUndoToast, type ToastContent } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Pressable, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';

/** A Schedule the test runs by hand: what is waiting, and for how long. */
function handSchedule() {
  const waiting: { run: () => void; delay: number; cancelled: boolean }[] = [];
  const schedule: Schedule = (run, delay) => {
    const job = { run, delay, cancelled: false };
    waiting.push(job);
    return () => {
      job.cancelled = true;
    };
  };
  return {
    schedule,
    delays: () => waiting.filter((job) => !job.cancelled).map((job) => job.delay),
    runAll: async () => {
      await act(async () => {
        for (const job of waiting.filter((each) => !each.cancelled)) {
          job.cancelled = true;
          job.run();
        }
        await Promise.resolve();
      });
    },
  };
}

function Opener({ toast }: { toast: ToastContent }) {
  const show = useUndoToast();
  return (
    <Pressable
      testID="open"
      onPress={() => {
        show(toast);
      }}
    >
      <Text>Open</Text>
    </Pressable>
  );
}

async function openToast(toast: ToastContent, schedule: Schedule) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <UndoToastProvider schedule={schedule}>
        <Opener toast={toast} />
      </UndoToastProvider>
    </EditionProvider>,
  );
  await fireEvent.press(screen.getByTestId('open'));
  await passTime(0);
}

async function passTime(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Where the toast is: how far below its place, and how opaque. */
function toastNow(): { below: number; opacity: number } {
  const style = getAnimatedStyle(screen.getByTestId('undo-toast')) as {
    transform?: { translateY?: number }[];
    opacity?: number;
  };
  return { below: style.transform?.[0]?.translateY ?? 0, opacity: style.opacity ?? 1 };
}

/** The countdown bar's share of its full width. */
function barLeft(): number | undefined {
  const style = getAnimatedStyle(
    screen.getByTestId('undo-toast-countdown', { includeHiddenElements: true }),
  ) as {
    transform?: { scaleX?: number }[];
  };
  return style.transform?.[0]?.scaleX;
}

function reduceMotion(on: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);
}

describe('the plate toast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('says its message, sinks away after 3.2 s and holds its place 0.3 s more', async () => {
    const clock = handSchedule();
    await openToast({ look: 'plate', message: 'Link copied.' }, clock.schedule);

    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Link copied.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(clock.delays()).toEqual([3200]);
    await clock.runAll();

    expect(clock.delays()).toEqual([700]);
    expect(screen.getByTestId('undo-toast')).toBeOnTheScreen();
    await clock.runAll();

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('holds «» to the name they quote, so a closing mark never wraps alone', async () => {
    await openToast({ look: 'plate', message: 'Made «Very long name».' }, handSchedule().schedule);

    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent(
      'Made «\u2060Very long name\u2060».',
    );
    expect(screen.getByLabelText('Made «Very long name».')).toBeOnTheScreen();
  });

  it('sinks back 30 pt as it fades out', async () => {
    reduceMotion(false);
    const clock = handSchedule();
    await openToast({ look: 'plate', message: 'Renamed.' }, clock.schedule);
    await passTime(400);
    await clock.runAll();
    await passTime(400);

    expect(toastNow()).toEqual({ below: 30, opacity: 0 });
  });

  it('still undoes on a late tap while it sinks away', async () => {
    const onPress = jest.fn();
    const clock = handSchedule();
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress } },
      clock.schedule,
    );
    await clock.runAll();
    await passTime(600);

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('waits for a finger held on its action, and runs it when the finger lifts', async () => {
    const onPress = jest.fn();
    const clock = handSchedule();
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress } },
      clock.schedule,
    );
    const undo = screen.getByRole('button', { name: 'Undo' });
    await fireEvent(undo, 'pressIn');
    await clock.runAll();
    await clock.runAll();

    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
    await fireEvent(undo, 'pressOut');
    await fireEvent.press(undo);

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('runs a countdown bar down along its foot while its action waits', async () => {
    reduceMotion(false);
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress: jest.fn() } },
      handSchedule().schedule,
    );
    await passTime(0);

    expect(barLeft()).toBe(1);
    await passTime(1600);

    expect(barLeft()).toBeCloseTo(0.5, 1);
  });

  it('shows no countdown without an action, or under Reduce Motion', async () => {
    reduceMotion(true);
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress: jest.fn() } },
      handSchedule().schedule,
    );

    expect(
      screen.queryByTestId('undo-toast-countdown', { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('rises 30 pt as it fades in over 0.4 s', async () => {
    reduceMotion(false);
    await openToast({ look: 'plate', message: 'Renamed.' }, handSchedule().schedule);

    expect(toastNow()).toEqual({ below: 30, opacity: 0 });
    await passTime(400);

    expect(toastNow()).toEqual({ below: 0, opacity: 1 });
  });

  it('fades in place under Reduce Motion', async () => {
    reduceMotion(true);
    await openToast({ look: 'plate', message: 'Renamed.' }, handSchedule().schedule);

    expect(toastNow()).toEqual({ below: 0, opacity: 0 });
    await passTime(1000);

    expect(toastNow()).toEqual({ below: 0, opacity: 1 });
  });

  it('runs its action once and closes', async () => {
    const onPress = jest.fn();
    const clock = handSchedule();
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress } },
      clock.schedule,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
    expect(clock.delays()).toEqual([]);
  });

  it('keeps its action in reach while VoiceOver is on', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const clock = handSchedule();
    await openToast(
      { look: 'plate', message: 'Deleted.', action: { label: 'Undo', onPress: jest.fn() } },
      clock.schedule,
    );

    await passTime(5000);

    expect(clock.delays()).toEqual([]);
    expect(toastNow().opacity).toBe(1);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });
});
