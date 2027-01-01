import type DateTimePicker from '@react-native-community/datetimepicker';
import type { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import type { DevicePlatform } from './device-platform';

/** iOS's time picker, a native view the app draws in a sheet. */
export type TimePickerSpinner = typeof DateTimePicker;
/** Android's clock dialog, which the system draws over the app. */
export type TimePickerDialogModule = typeof DateTimePickerAndroid;

/** What the clock dialog starts at, its buttons say, and whom it tells. */
export interface TimePickerDialogAsk {
  readonly value: Date;
  readonly labels: { readonly done: string; readonly cancel: string };
  /** The time kept with the dialog's «Готово». */
  readonly onPick: (picked: Date) => void;
  /** The dialog left without a time: «Скасувати», Back or a tap beside it. */
  readonly onClose: () => void;
}

/**
 * The time picker this device has: iOS's spinner, which the app draws in a
 * Bottom Sheet, or Android's clock dialog in the 24-hour form, which opens
 * over the app and closes itself.
 */
export type DeviceTimePicker =
  | { readonly form: 'spinner'; readonly Spinner: TimePickerSpinner }
  | {
      readonly form: 'dialog';
      open(ask: TimePickerDialogAsk): void;
      /** Closes the dialog the app opened, when the screen under it goes. */
      dismiss(): void;
    };

/** The native registries the picker's presence is read from. */
export interface TimePickerRegistries {
  hasViewManager(name: string): boolean;
  hasModule(name: string): boolean;
}

/**
 * Whether the installed binary has the time picker of `platform`: iOS's
 * native view, or Android's time picker module.
 */
export function timePickerPresent(
  platform: DevicePlatform,
  registries: TimePickerRegistries,
): boolean {
  return platform === 'android'
    ? registries.hasModule('RNCTimePicker')
    : registries.hasViewManager('RNDateTimePicker');
}

/**
 * The time picker of `platform`, from the picker's JavaScript the binary
 * loads (`spinner` on iOS, `dialog` on Android), or undefined without it.
 */
export function deviceTimePickerOf(
  platform: DevicePlatform,
  load: {
    spinner: () => TimePickerSpinner | undefined;
    dialog: () => TimePickerDialogModule | undefined;
  },
): DeviceTimePicker | undefined {
  if (platform === 'ios') {
    const Spinner = load.spinner();
    return Spinner === undefined ? undefined : { form: 'spinner', Spinner };
  }
  const dialog = load.dialog();
  if (dialog === undefined) return undefined;
  return {
    form: 'dialog',
    open({ value, labels, onPick, onClose }) {
      dialog.open({
        mode: 'time',
        display: 'clock',
        is24Hour: true,
        value,
        positiveButton: { label: labels.done },
        negativeButton: { label: labels.cancel },
        onValueChange: (_, picked) => {
          onPick(picked);
        },
        onDismiss: onClose,
      });
    },
    dismiss() {
      void dialog.dismiss('time');
    },
  };
}
