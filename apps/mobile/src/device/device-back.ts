import { BackHandler } from 'react-native';

/**
 * Android's Back, the system button or gesture. iOS has none, so no press
 * ever comes there. A screen with a Modal on top never hears it: the Modal
 * closes on it (`onRequestClose`).
 */
export interface DeviceBack {
  /**
   * Hands each Back press to `take`, the one subscribed last first: it
   * returns true when it took the press, and false to leave it to the one
   * before, and at last to the system. Returns the call that stops it.
   */
  readonly onPress: (take: () => boolean) => () => void;
  /** Leaves the app to the system, as Back does at the root of a task. */
  readonly leave: () => void;
}

export const deviceBack: DeviceBack = {
  onPress(take) {
    const subscription = BackHandler.addEventListener('hardwareBackPress', take);
    return () => {
      subscription.remove();
    };
  },
  leave() {
    BackHandler.exitApp();
  },
};
