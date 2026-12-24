import { BottomSheet, Button, SheetTitle, useEdition, useTokens } from '@slovo/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { nativeModules } from '../device/device-native-modules';
import { devicePlatform } from '../device/device-platform';
import {
  deviceTimePickerOf,
  type DeviceTimePicker,
  type TimePickerDialogModule,
  type TimePickerSpinner,
} from '../device/device-time-picker';
import { editionStrings } from '../edition/edition';

type PickerModule = typeof import('@react-native-community/datetimepicker');

/** The device's time picker once looked up. */
let lookedUp: { readonly picker: DeviceTimePicker | undefined } | undefined;

/**
 * The device's time picker, or undefined when the installed binary lacks it
 * (a dev client built before the 0.4 batch). The module is required here and
 * nowhere else: a static import would stop the app at start.
 */
function deviceTimePicker(): DeviceTimePicker | undefined {
  lookedUp ??= {
    picker: deviceTimePickerOf(devicePlatform, {
      spinner: () =>
        nativeModules.load(
          'timePicker',
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          () => (require('@react-native-community/datetimepicker') as PickerModule).default,
        ),
      dialog: (): TimePickerDialogModule | undefined =>
        nativeModules.load(
          'timePicker',
          () =>
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            (require('@react-native-community/datetimepicker') as PickerModule)
              .DateTimePickerAndroid,
        ),
    }),
  };
  return lookedUp.picker;
}

/** Whether the installed binary has the time picker; without it, adding and changing a time are off. */
export function timePickerAvailable(): boolean {
  return deviceTimePicker() !== undefined;
}

/**
 * The system time picker while `visible`: it starts at `value`, «Готово»
 * hands the picked time to `onPick`, and «Скасувати» closes it without a
 * pick. On iOS it is a spinner in a bottom sheet, which a tap on the scrim,
 * a drag down on its top or VoiceOver's escape close too; on Android the
 * system's clock dialog in the 24-hour form, which Back or a tap beside it
 * close. The screen opens it only while `timePickerAvailable()`.
 */
export function TimePickerSheet({
  visible,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: Date;
  onPick: (picked: Date) => void;
  onClose: () => void;
}) {
  const picker = deviceTimePicker();
  if (picker?.form === 'dialog') {
    return (
      <TimePickerDialog
        dialog={picker}
        visible={visible}
        value={value}
        onPick={onPick}
        onClose={onClose}
      />
    );
  }
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="time-picker-sheet">
      <SheetContent Spinner={picker?.Spinner} value={value} onPick={onPick} onCancel={onClose} />
    </BottomSheet>
  );
}

/** Android's clock dialog: opens as `visible` turns true, and is closed if the screen goes first. */
function TimePickerDialog({
  dialog,
  visible,
  value,
  onPick,
  onClose,
}: {
  dialog: Extract<DeviceTimePicker, { form: 'dialog' }>;
  visible: boolean;
  value: Date;
  onPick: (picked: Date) => void;
  onClose: () => void;
}) {
  const strings = editionStrings.notifications;
  const open = useEffectEvent(() => {
    dialog.open({
      value,
      labels: { done: strings.done, cancel: strings.cancel },
      onPick,
      onClose,
    });
  });
  useEffect(() => {
    if (!visible) return undefined;
    open();
    return () => {
      dialog.dismiss();
    };
  }, [visible, dialog]);
  return null;
}

function SheetContent({
  Spinner: Picker,
  value,
  onPick,
  onCancel,
}: {
  Spinner: TimePickerSpinner | undefined;
  value: Date;
  onPick: (picked: Date) => void;
  onCancel: () => void;
}) {
  const { colors, colorScheme } = useTokens();
  const { voice } = useEdition();
  const strings = editionStrings.notifications;
  const [picked, setPicked] = useState(value);

  return (
    <>
      <SheetTitle>{strings.pickerLabel}</SheetTitle>
      <View style={styles.picker}>
        {Picker !== undefined && (
          <Picker
            testID="time-picker"
            accessibilityLabel={strings.pickerLabel}
            mode="time"
            display="spinner"
            value={picked}
            locale={voice.accessibilityLanguage}
            themeVariant={colorScheme}
            textColor={colors.ink}
            onValueChange={(_, date) => {
              setPicked(date);
            }}
          />
        )}
      </View>
      <Button
        testID="time-picker-done"
        label={strings.done}
        onPress={() => {
          onPick(picked);
        }}
      />
      <Button
        testID="time-picker-cancel"
        variant="neutral"
        label={strings.cancel}
        onPress={onCancel}
      />
    </>
  );
}

const styles = StyleSheet.create({
  // The sheet's own gap spaces the plate, the spinner and each button.
  picker: { alignItems: 'center' },
});
