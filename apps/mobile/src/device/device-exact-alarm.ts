import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

import { nativeModules } from './device-native-modules';
import { createExactAlarm, type ExactAlarm, type ExactAlarmModule } from './exact-alarm';
import { onForegroundChange } from '../foreground/in-foreground';

/**
 * The app's own exact-alarm module on Android (`modules/exact-alarm`), or
 * undefined on iOS and in a binary built before it. Required here and nowhere else.
 */
const exactAlarmModule =
  Platform.OS === 'android'
    ? nativeModules.load('exactAlarm', () =>
        requireNativeModule<ExactAlarmModule>('SlovoExactAlarm'),
      )
    : undefined;

/** Android's exact-alarm permission, or undefined where there is no module, so no «Точний час» row shows. */
export const deviceExactAlarm: ExactAlarm | undefined =
  exactAlarmModule === undefined
    ? undefined
    : createExactAlarm(exactAlarmModule, onForegroundChange);
