import type { HapticEngine } from '@slovo/core';
import * as ExpoHaptics from 'expo-haptics';
import { Platform } from 'react-native';

/** A haptic the device cannot play (a simulator, an old iPhone) is simply skipped. */
function skipFailure(played: Promise<void>): void {
  played.catch(() => undefined);
}

/** The device's haptic motor, over `expo-haptics`. Play through the `Haptics` of the Core only. */
export const hapticEngine: HapticEngine = {
  selection: () => {
    // On Android `selectionAsync` runs the motor for 50 ms, a buzz on every Feed
    // page; the system's own tick is as light as iOS's, and off with its touch feedback.
    skipFailure(
      Platform.OS === 'android'
        ? ExpoHaptics.performAndroidHapticsAsync(ExpoHaptics.AndroidHaptics.Clock_Tick)
        : ExpoHaptics.selectionAsync(),
    );
  },
  impactLight: () => {
    skipFailure(ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light));
  },
  impactMedium: () => {
    skipFailure(ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium));
  },
  success: () => {
    skipFailure(ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success));
  },
  warning: () => {
    skipFailure(ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning));
  },
};
