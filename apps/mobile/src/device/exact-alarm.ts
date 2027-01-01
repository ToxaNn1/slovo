/**
 * The app's Android-only module `modules/exact-alarm`: whether the reader
 * allows exact alarms, always true before Android 12, which asks for none, and
 * the call that opens the system page «Alarms & reminders» for the app.
 */
export interface ExactAlarmModule {
  readonly allowed: () => boolean;
  readonly openSettings: () => Promise<void>;
}

/**
 * Android 12+'s exact-alarm permission as the screens read it: whether it is
 * given, a subscription that tells when it may have changed, and the call that
 * opens the system page where the reader gives or takes it away. With it,
 * expo-notifications fires each notification at its minute on most phones
 * (some makers' Androids hold it back by minutes); without it, Android may
 * show one up to an hour late (#2888). Taking it away stops the app and cancels
 * its exact alarms: no notification comes until the next launch, which plans
 * them again, or a restart of the phone.
 */
export interface ExactAlarm {
  readonly allowed: () => boolean;
  /** Calls `listener` whenever the permission may have changed; returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
  readonly openSettings: () => Promise<void>;
}

/**
 * The permission on the module, read again each time the app comes back to the
 * foreground (`onForegroundChange`), as the reader changes it on the system page.
 */
export function createExactAlarm(
  module: ExactAlarmModule,
  onForegroundChange: (listener: () => void) => () => void,
): ExactAlarm {
  return {
    allowed: () => module.allowed(),
    subscribe: onForegroundChange,
    openSettings: () => module.openSettings(),
  };
}
