import { describe, expect, it } from 'vitest';

import {
  deviceTimePickerOf,
  timePickerPresent,
  type TimePickerDialogModule,
  type TimePickerSpinner,
} from './device-time-picker';

/** A binary's native registries, faked: it has the views and modules named. */
const registries = (...present: string[]) => ({
  hasViewManager: (name: string) => present.includes(name),
  hasModule: (name: string) => present.includes(name),
});

// Ticket #2841: the presence check looked for iOS's view on Android too.
describe('the time picker’s presence', () => {
  it('reads iOS’s native view on iOS', () => {
    expect(timePickerPresent('ios', registries('RNDateTimePicker'))).toBe(true);
    expect(timePickerPresent('ios', registries('RNCTimePicker'))).toBe(false);
  });

  it('reads Android’s time picker module on Android', () => {
    expect(timePickerPresent('android', registries('RNCTimePicker'))).toBe(true);
    expect(timePickerPresent('android', registries('RNDateTimePicker'))).toBe(false);
  });
});

/** The opens Android's picker module was asked, and the dismissals. */
function fakeDialogModule() {
  const opened: Parameters<TimePickerDialogModule['open']>[0][] = [];
  const dismissed: unknown[] = [];
  const module: TimePickerDialogModule = {
    open: (args) => {
      opened.push(args);
    },
    dismiss: (mode) => {
      dismissed.push(mode);
      return Promise.resolve(true);
    },
  };
  return { module, opened, dismissed };
}

const Spinner = (() => null) as unknown as TimePickerSpinner;

describe('the device’s time picker', () => {
  it('is iOS’s spinner on iOS, and none while the binary lacks it', () => {
    const dialog = fakeDialogModule().module;
    expect(deviceTimePickerOf('ios', { spinner: () => Spinner, dialog: () => dialog })).toEqual({
      form: 'spinner',
      Spinner,
    });
    expect(
      deviceTimePickerOf('ios', { spinner: () => undefined, dialog: () => dialog }),
    ).toBeUndefined();
  });

  it('is Android’s clock dialog on Android, in the 24-hour form, with the Edition’s buttons', () => {
    const fake = fakeDialogModule();
    const picker = deviceTimePickerOf('android', {
      spinner: () => Spinner,
      dialog: () => fake.module,
    });
    if (picker?.form !== 'dialog') throw new Error('no dialog');
    const picks: Date[] = [];
    let closed = 0;
    const value = new Date(2026, 9, 27, 9, 0);

    picker.open({
      value,
      labels: { done: 'Готово', cancel: 'Скасувати' },
      onPick: (picked) => picks.push(picked),
      onClose: () => (closed += 1),
    });
    expect(fake.opened[0]).toMatchObject({
      mode: 'time',
      display: 'clock',
      is24Hour: true,
      value,
      positiveButton: { label: 'Готово' },
      negativeButton: { label: 'Скасувати' },
    });

    const event = { nativeEvent: { timestamp: 0, utcOffset: 0 } };
    fake.opened[0]?.onValueChange?.(event, new Date(2026, 9, 27, 7, 30));
    fake.opened[0]?.onDismiss?.();
    expect(picks.map((picked) => picked.getHours() * 60 + picked.getMinutes())).toEqual([450]);
    expect(closed).toBe(1);

    picker.dismiss();
    expect(fake.dismissed).toEqual(['time']);
  });

  it('is none on Android while the binary lacks the picker', () => {
    expect(
      deviceTimePickerOf('android', { spinner: () => Spinner, dialog: () => undefined }),
    ).toBeUndefined();
  });
});
