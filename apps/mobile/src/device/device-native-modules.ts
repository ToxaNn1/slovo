import { requireOptionalNativeModule } from 'expo';
import { TurboModuleRegistry, UIManager } from 'react-native';

import { devicePlatform } from './device-platform';
import { timePickerPresent } from './device-time-picker';
import { createNativeModules } from './native-module';

/**
 * The native modules the installed binary has, looked up in its registries:
 * the Expo modules by name, the time picker, a native view on iOS in the view
 * manager registry and a module on Android in the module registry, and the view capture of the Share Card in the module
 * registry. The widget needs two: `expo-file-system` for the App Group's
 * container and the Apple targets' storage module, which asks WidgetKit to
 * reload; Android's has a module of its own (`modules/widget`), a name apart, so
 * Settings › «Віджети» stays the iPhone's. Sharing needs the view capture, with `expo-file-system` to move
 * its image into the cache. Content updates need `expo-file-system` to keep
 * a downloaded Language Pack, the Data export to write its file, and the Session needs `expo-secure-store`, the
 * Keychain. Google sign-in needs Google's SDK, a module of the registry, and
 * Sign in with Apple Expo's Apple authentication module. About reports the
 * installed build with `expo-application` and the update it runs with
 * `expo-updates`. The iPhone search needs the app's own Spotlight module
 * (`modules/spotlight`). The Interface sounds play with `expo-audio`. Android
 * shares a file through the app's own chooser module (`modules/share-chooser`)
 * and reads the exact-alarm permission through `modules/exact-alarm`. A
 * Feedback names the phone's model with `expo-device`. The app icon changes
 * through `modules/app-icon`, and a wallpaper is saved to Photos through
 * `modules/photos`, both on iOS alone.
 */
export const nativeModules = createNativeModules({
  notifications: () =>
    requireOptionalNativeModule('ExpoNotificationScheduler') !== null &&
    requireOptionalNativeModule('ExpoNotificationPermissionsModule') !== null,
  timePicker: () =>
    timePickerPresent(devicePlatform, {
      hasViewManager: (name) => UIManager.hasViewManagerConfig(name),
      hasModule: (name) => TurboModuleRegistry.get(name) !== null,
    }),
  widget: () =>
    requireOptionalNativeModule('FileSystem') !== null &&
    requireOptionalNativeModule('ExtensionStorage') !== null,
  androidWidget: () => requireOptionalNativeModule('SlovoWidget') !== null,
  shareCapture: () =>
    TurboModuleRegistry.get('RNViewShot') !== null &&
    requireOptionalNativeModule('FileSystem') !== null,
  contentUpdates: () => requireOptionalNativeModule('FileSystem') !== null,
  dataExport: () => requireOptionalNativeModule('FileSystem') !== null,
  keychain: () => requireOptionalNativeModule('ExpoSecureStore') !== null,
  googleSignIn: () => TurboModuleRegistry.get('RNGoogleSignin') !== null,
  appleSignIn: () => requireOptionalNativeModule('ExpoAppleAuthentication') !== null,
  application: () => requireOptionalNativeModule('ExpoApplication') !== null,
  updates: () => requireOptionalNativeModule('ExpoUpdates') !== null,
  spotlight: () => requireOptionalNativeModule('SlovoSpotlight') !== null,
  audio: () => requireOptionalNativeModule('ExpoAudio') !== null,
  shareChooser: () => requireOptionalNativeModule('SlovoShareChooser') !== null,
  exactAlarm: () => requireOptionalNativeModule('SlovoExactAlarm') !== null,
  device: () => requireOptionalNativeModule('ExpoDevice') !== null,
  appIcon: () => requireOptionalNativeModule('SlovoAppIcon') !== null,
  photos: () => requireOptionalNativeModule('SlovoPhotos') !== null,
});
